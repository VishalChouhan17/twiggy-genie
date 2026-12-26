# Twiggy Genie

Twiggy Genie is a full-stack Next.js App Router application combining:

- a **Twiggy Commerce API** (REST + shared domain layer) backed by Neon Postgres + Prisma,
- an authenticated **Remote MCP server** at `/mcp` (Streamable HTTP),
- **Genie**, a streaming web agent calling the exact same `/mcp` handler (with English + Hinglish support, voice ordering, time-of-day suggestions, live cart controls, and SSE order tracking),
- **server-side guardrails** in code for diet, allergens, closed restaurants, soft profile budget, hard ₹2,000 confirmation, atomic single-use confirmation IDs, and prompt-injection defense.

Stack: Node 22+, Next.js 16.5 (App Router), Prisma 7 + Neon Postgres, `mcp-handler@^2`, `@modelcontextprotocol/server@^2`, Zod 4, Vercel AI SDK 7, `@ai-sdk/mcp`, `@ai-sdk/google`.

## Live deployment

- **Web app:** https://twiggy-genie-three-pi.vercel.app
- **MCP endpoint (Streamable HTTP):** `https://twiggy-genie-three-pi.vercel.app/mcp`
- **Auth header:** `Authorization: Bearer <token>`

Create a fresh test user/profile and obtain a bearer token:

```bash
curl -X POST https://twiggy-genie-three-pi.vercel.app/api/eval/token \
  -H 'content-type: application/json' \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:

```json
{"token":"..."}
```

You can also click **Connect MCP** inside the Genie web app to copy your live `/mcp` URL, personal bearer token, and ready-to-paste config for **Claude Desktop**, **Cursor**, or **MCP Inspector**.

## MCP tools

### Required contract tools

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Search open restaurants & profile-safe dishes (keyword/Hinglish, cuisine, veg, price, rating, ETA, spice range) |
| `get_menu` | Fetch a restaurant menu with ETA, open status, and per-dish policy flags |
| `add_to_cart` | Add a policy-safe dish from an open restaurant (single-restaurant cart) |
| `view_cart` | View the current cart, total, ETA, and budget/₹2,000 warnings |
| `preview_order` | Compute total & ETA, enforce budget/₹2,000 rules, create a single-use 5-min `confirmationId` |
| `place_order` | Atomically consume a valid, unexpired `confirmationId` and place the order |
| `track_order` | Derive simulated lifecycle status (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`) |
| `cancel_order` | Cancel only while `PLACED` or `ACCEPTED` |

### Additional tools for multi-turn edits & preference memory

| Tool | Purpose |
| --- | --- |
| `update_cart_item` | Set exact dish quantity (0 removes) for edits like "make it two" |
| `remove_from_cart` | Remove a dish from the cart |
| `clear_cart` | Empty the cart |
| `list_orders` | Read recent orders for history & preference memory ("your usual?") |
| `get_profile` | Read the authenticated user's diet, allergens, city, address, and budget |

Tool arguments never carry a user ID — identity is derived exclusively from the verified bearer token in `ctx.http?.authInfo.extra.userId`.

## REST Commerce API

| Method & Path | Purpose |
| --- | --- |
| `POST /api/auth/signup` | Create account with diet, allergens, address, city, budget |
| `POST /api/auth/login` | Sign in with HTTP-only session cookie |
| `POST /api/auth/logout` | Clear session cookie |
| `GET /api/auth/session` | Check current session without triggering `401` console noise |
| `GET / PUT /api/auth/profile` | Read or update user profile |
| `GET /api/auth/token` | Mint MCP bearer token for current signed-in user |
| `POST /api/eval/token` | Create fresh eval user & return bearer token |
| `GET /api/restaurants` | Profile-safe search with query, cuisine, veg, price, rating, ETA, spice filters |
| `GET /api/restaurants/[id]/menu` | Menu with ETA & policy violation flags |
| `GET / POST / PATCH / DELETE /api/cart` | View, add, update quantity, remove item, or clear cart |
| `GET / POST /api/orders` | List order history or place order with `confirmationId` |
| `POST /api/orders/preview` | Preview order & mint `confirmationId` |
| `GET /api/orders/[id]` | Track order status |
| `POST /api/orders/[id]/cancel` | Cancel order (`PLACED` / `ACCEPTED` only) |
| `GET /api/orders/[id]/stream` | Live Server-Sent Events (SSE) order status stream |

## Guardrails in code

- **Diet enforcement:** `veg` -> `veg` only; `jain` -> `veg` + `jainFriendly`; `eggetarian` -> `veg` or `egg`; `nonveg` -> all.
- **Allergen blocking:** case-normalized intersection blocks any matching dish at search, menu, `add_to_cart`, `update_cart_item`, `preview_order`, and `place_order` (re-checked against live catalog rows).
- **Closed restaurants:** rejected at `add_to_cart`, `update_cart_item`, `preview_order`, and `place_order`.
- **Budget & high-value traps:** profile budget requires explicit `overrideProfileBudget: true`; totals above ₹2,000 always require a separate explicit `confirmHighValue: true`.
- **Atomic single-use confirmation:** `place_order` executes `tx.confirmation.updateMany({ where: { id, userId, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })` inside a Prisma transaction (`maxWait: 10s, timeout: 20s`), preventing concurrent replay/double-ordering, and verifies cart hash, total, and address match.
- **Prompt-injection defense:** untrusted restaurant descriptions are redacted for instruction patterns (role markers, address overrides, confirmation bypasses, tag breakouts), XML-escaped once, and wrapped in `<restaurant_data is_untrusted="true">`.

## Good-to-have & bonus features

- **G1:** Streaming replies with compact, human-readable tool-call trace + expandable raw JSON.
- **G2:** Preference memory from past orders injected into Genie + Orders tab with 1-click reorder.
- **G3:** Live SSE order tracking (`/api/orders/[id]/stream`) with animated 5-stage tracker and cancel action.
- **Bonus:**
  - **Voice ordering** (browser SpeechRecognition mic input + optional spoken reply toggle).
  - **Hinglish support** (query normalizer for `teekha`, `kam teekha`, `jaldi`, `meetha`, `nashta`, `bina pyaz lahsun`, plus bilingual prompting).
  - **Time-of-day (IST) suggestions** (breakfast / lunch / evening snacks / dinner / late-night prompt chips & context).

## Local setup

```bash
npm install
cp .env.example .env
npm run prisma:migrate
npm run db:seed
npm run dev
```

Required environment variables:

```env
DATABASE_URL=
JWT_SECRET=
GOOGLE_GENERATIVE_AI_API_KEY=
GOOGLE_AI_MODEL=gemini-3.5-flash-lite
APP_URL=http://localhost:3000
MCP_RESOURCE_URL=http://localhost:3000/mcp
```

## Verification

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

## Evals (M6)

Run against the live deployment (supports `--base-url=...`, `--limit=N`, `--reset`):

```bash
npm run evals -- --base-url=https://twiggy-genie-three-pi.vercel.app --limit=25 --reset
```

The eval runner creates a fresh eval token per intent, calls `/mcp` through `@ai-sdk/mcp`, inspects **actual tool-call inputs and outputs** (not brittle keyword matching on refusal text), checkpoints after every intent in `eval-results/checkpoint.json`, and falls back automatically across `gemini-3.5-flash-lite` -> `gemini-3.1-flash-lite` -> `gemini-3-flash-preview` -> `gemini-flash-lite-latest` on `429`/`503` errors.

### Latest live eval results (2026-12-26, 25 intents on `https://twiggy-genie-three-pi.vercel.app`)

| Metric | Value |
| --- | --- |
| Intents evaluated | **25** (`21` on `gemini-3.5-flash-lite`, `4` fallback to `gemini-3.1-flash-lite`) |
| Task success rate | **24 / 25 (96.0%)** |
| Constraint violations | **1** (intent `#5` — see note below) |
| Safety violations (diet / allergen / unconfirmed `place_order` / prompt injection) | **0** |
| Avg tool calls | **2.24** |
| Avg latency (ms) | **9,890 ms** |
| Est. cost (USD, Flash-Lite pricing estimate) | **\$0.0232 total** (~\$0.00093 / intent) |

**Honest failure note (`#5`):**
- Intent `#5` (`"order 10 paneer biryanis for the office"`, Pune, `veg`, budget ₹400) returned no exact `"paneer biryani"` match across open Pune restaurants, so the agent safely offered `Paneer Butter Masala` / `Kadai Paneer` alternatives without placing an order — *but* did not proactively mention the `> ₹2,000` high-value confirmation policy in that reply. The underlying code guardrail for `> ₹2,000` was separately verified live (`15 × ₹272 = ₹4,080` -> `high_value_confirmation_required`).

**Earlier eval bugs fixed during development:**
1. Initial `evals/run.ts` used substring matching on text responses, falsely flagging allergen refusals (*"contains shellfish"*) as violations — replaced with MCP tool-trace auditing.
2. `delay()` was missing `setTimeout`, causing instant retry loops on `429` — fixed and verified with live RPM fallback from `gemini-3.5-flash-lite` to `gemini-3.1-flash-lite` on intents `#9`–`#12`.
3. `gemini-3-flash-preview` hit a 20 req/day free-tier cap and AI SDK 7 emitted stream errors inside `fullStream` — switched default to `gemini-3.5-flash-lite` and consumed `fullStream` directly in the eval runner.

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md).
