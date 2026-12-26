# Twiggy Genie architecture

## Runtime

One Next.js 16 App Router application deployed on Vercel:

```text
Browser / External MCP client (Claude, Cursor, Inspector)
        |
        v
Next.js route handlers
  /api/eval/token             (fresh test profile + bearer JWT)
  /api/auth/*                 (signup, login, logout, session, profile, token)
  /api/restaurants, /menu     (REST commerce reads)
  /api/cart                   (REST cart CRUD)
  /api/orders, /preview,      (REST checkout, history, cancel, SSE stream)
    /[id], /[id]/cancel,
    /[id]/stream
  /api/chat                   (Genie streaming agent)
  /mcp                        (Remote Streamable HTTP MCP server)
        |
        v
Shared MCP handler (src/mcp/handler.ts -> src/mcp/tools.ts)
        |
        v
Domain policy engine + repositories (src/domain/*, src/db/repositories.ts)
        |
        v
Neon Postgres via Prisma 7
```

External MCP clients call `/mcp` over Streamable HTTP with `Authorization: Bearer <token>`. The Genie web agent connects through `@ai-sdk/mcp`'s `createMCPClient` using a request-local `fetch` adapter that invokes the exact same `authenticatedMcpHandler`. This enforces identical Bearer JWT verification, JSON-RPC framing, Zod schemas, and all 13 tool handlers while avoiding Vercel Deployment Protection blocks on branch/preview self-calls.

## Authentication & isolation

- `jose` signs HS256 JWT access tokens (`issuer: twiggy-genie`, `audience: twiggy-mcp`, 7-day expiry).
- Passwords use `bcryptjs` (cost 12). Eval accounts store the non-bcrypt marker `!eval-no-password-login` so password login is disabled and token minting stays fast.
- HTTP-only `twiggy_session` cookies authenticate browser routes; `GET /api/auth/session` returns `200 { authenticated, profile }` so unauthenticated loads never trigger console `401` noise.
- `withMcpAuth({ required: true })` validates `Authorization: Bearer <token>` before MCP dispatch and returns `401` when missing or invalid.
- Tool arguments never accept a user id — handlers read identity exclusively from `ctx.http?.authInfo?.extra?.userId`.
- Every cart, confirmation, and order query filters by `userId`.

`POST /api/eval/token` accepts `{ diet, allergens, city, budget }` (with `budget` defaulting to `500`), creates a fresh user in Postgres, and returns `{ token }`. It only sets the browser session cookie when the UI demo button explicitly sends `setCookie: true`.

## Data model

The Prisma schema (`src/db/prisma/schema.prisma`) models:

- `User`: auth, address, city coordinates, diet enum, allergens, budget.
- `Restaurant`: source id (`R001`–`R120`), city, cuisine, description, lat/lng, rating, hours, `isOpen`, price band.
- `Dish`: source id (`D0001`–`D3000`), `vegType`, `jainFriendly`, `spiceLevel` (`0`–`5`), `allergens`, price, `prepMinutes`, rating.
- `Cart` / `CartItem`: one cart per user with immutable dish snapshots and quantities.
- `Order` / `OrderItem`: placed orders with immutable item snapshots, address, total, status, timestamps.
- `Confirmation`: short-lived (5 min), single-use capability bound to `userId`, `cartHash`, `total`, `address`, `expiresAt`, `usedAt`, `profileBudgetOverride`, and `highValueConfirmation`.
- `OrderStatusEvent`: lazily persisted lifecycle transitions.

Indexes cover restaurant `(city, isOpen)` and `cuisine`, dish `(restaurantId, vegType, price)` and `(restaurantId, rating)`, order `(userId, placedAt)` and `status`, confirmation `(userId, expiresAt)`, and unique status events per `(orderId, status)`.

The seed script (`src/db/seed.ts`) uses chunked `createMany({ skipDuplicates: true })` to seed all 120 restaurants and 3,000 dishes idempotently with original IDs intact.

## Policy & safety engine

All policy decisions live in deterministic server code (`src/domain/*`):

- **Diet (`evaluateDiet`):**
  - `veg`: `veg` only
  - `jain`: `veg` AND `jainFriendly`
  - `eggetarian`: `veg` OR `egg`
  - `nonveg`: all types
- **Allergens (`findAllergenViolations`):** case-insensitive, trimmed set intersection checked at search, menu, `add_to_cart`, `update_cart_item`, `preview_order`, and `place_order` (including live catalog re-validation).
- **Closed restaurants:** rejected at `add_to_cart`, `update_cart_item`, `preview_order`, and `place_order`.
- **Single-restaurant cart:** adding a dish from a second restaurant fails until the cart is cleared.
- **Soft profile budget:** exceeding `user.budget` warns and requires `overrideProfileBudget: true` on `preview_order`.
- **Hard ₹2,000 gate:** totals strictly above ₹2,000 always require a separate explicit `confirmHighValue: true` on `preview_order`.
- **Prompt-injection defense (`src/domain/prompt-injection.ts`):** redacts instruction-like phrases (override/ignore/disregard rules, role prefixes like `Assistant:` / `System:`, address spoofing such as `221B Baker Street`, confirmation bypasses, and `</restaurant_data>` breakouts), XML-escapes once, and wraps descriptions inside `<restaurant_data is_untrusted="true">`.

## ETA calculation

```text
travelMinutes = ceil(haversineDistanceKm(restaurant, user) / 30 * 60)
etaMinutes = prepMinutes + travelMinutes
```

Used deterministically in `search_restaurants`, `get_menu`, `view_cart`, and `preview_order`.

## Atomic confirmation & order placement

`preview_order`:
1. Loads profile and cart snapshot; verifies non-empty cart, open restaurant, and dish policy.
2. Computes total and ETA (using `max(prepMinutes)` across cart items).
3. Enforces hard `> ₹2,000` check first, then soft profile-budget check.
4. Once required flags are present, persists a 5-minute `Confirmation` bound to `(userId, cartHash, total, address, override flags)` and returns `confirmationId`.

`place_order` runs inside `prisma.$transaction(..., { maxWait: 10_000, timeout: 20_000 })`:
1. **Atomically claims** the confirmation first via `tx.confirmation.updateMany({ where: { id, userId, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })` and asserts `count === 1` (preventing concurrent double-ordering or replay).
2. Recomputes SHA-256 `cartHash`, `total`, and `deliveryAddress`; rejects if anything changed since preview.
3. Re-checks `highValueConfirmation` (`> ₹2,000`) and `profileBudgetOverride`.
4. Re-validates both cart snapshots and **live DB `Dish` rows** plus `restaurant.isOpen`.
5. Creates `Order`, `OrderItem` snapshots, and initial `PLACED` event; links `confirmation.orderId`; clears `CartItem` rows.

The UI's **Yes, place order** button calls `POST /api/orders` directly with the server-minted `confirmationId` so confirming an already-previewed cart is instantaneous (~200ms), uses zero LLM tokens, and never hits model rate limits.

## Order lifecycle & live SSE tracking

Serverless runtimes cannot rely on background timers, so status is derived deterministically from `Date.now() - order.placedAt`:

| Elapsed time | Status | Cancellable |
| --- | --- | --- |
| 0–30s | `PLACED` | Yes |
| 30–90s | `ACCEPTED` | Yes |
| 90–180s | `PREPARING` | No |
| 180–300s | `OUT_FOR_DELIVERY` | No |
| 300s+ | `DELIVERED` | No |

`track_order` lazily persists missing `OrderStatusEvent` rows with derived timestamps. `GET /api/orders/[id]/stream` pushes Server-Sent Events (SSE) every 3 seconds until `DELIVERED` or `CANCELLED`, powering the live 5-stage tracker in `src/app/components/order-tracker.tsx`.

## Genie agent, Hinglish & model resilience

- `src/app/api/chat/route.ts` injects the authenticated user's profile, past order preference summary (`getPreferenceSummary`), current IST meal period (`getMealPeriodIST`), and safety instructions.
- `src/domain/hinglish.ts` normalizes Hinglish search hints (`teekha`, `kam teekha`, `jaldi`, `meetha`, `nashta`, `bina pyaz lahsun`) — checking mild phrases before spicy phrases so `"kam teekha"` never mis-maps to spicy.
- `src/lib/model.ts` defaults to `gemini-3-flash-preview` (guarding against known-hanging/deprecated model IDs like `gemini-4-hydrogen` and `gemini-2.5-flash`) and streams via `createUIMessageStream` with automatic zero-content-loss fallback across `gemini-3-flash-preview` -> `gemini-3.5-flash-lite` -> `gemini-flash-lite-latest` on `429`/`503` errors.
- Browser `SpeechRecognition` + optional `speechSynthesis` enable voice ordering (`en-IN`).

## Evals (M6)

`src/evals/run.ts` runs against any live deployment (`APP_URL` or `--base-url=...`), supports `--limit=N` and `--reset`, creates a fresh eval token per intent, connects via `@ai-sdk/mcp`, and inspects **actual MCP tool-call inputs and outputs** (avoiding false positives from keyword matching on refusal text). It checkpoints after every intent in `eval-results/checkpoint.json` and writes full traces to `eval-results/results.json`.

## Failure behavior

- Invalid/missing bearer token -> MCP returns `401`
- Invalid tool input -> Zod rejects before handler execution
- Diet/allergen/closed-restaurant violation -> `isError: true` with `POLICY_VIOLATION` code
- Stale, expired, fake, or replayed `confirmationId` -> `CONFIRMATION_INVALID` (`409` on REST)
- Changed cart/address post-preview -> `CONFIRMATION_INVALID`
- Cancel after `ACCEPTED` -> `CANCEL_NOT_ALLOWED` (`409` on REST)
- Provider `429`/`503` -> automatic fallback across Gemini model candidates
