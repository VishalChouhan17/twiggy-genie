# Twiggy Genie architecture

## Runtime

One Next.js App Router application runs on Vercel:

```text
Browser / MCP client
        |
        v
Next.js route handlers
  /api/eval/token
  /api/auth/*
  /api/chat
  /mcp
        |
        v
Domain policy + repositories
        |
        v
Neon Postgres via Prisma
```

The web agent calls `/mcp` using `createMCPClient` from `@ai-sdk/mcp`. External MCP clients call the same endpoint. This prevents the web agent and external assistants from drifting into separate implementations.

## Authentication

- `jose` signs JWT access tokens with HS256.
- Passwords use bcryptjs with cost 12.
- HTTP-only cookies serve web auth.
- The same signed JWT is accepted as `Authorization: Bearer <token>` for MCP.
- `withMcpAuth({ required: true })` verifies the bearer token before MCP dispatch.
- Tool handlers read the authenticated user id from `ctx.http?.authInfo.extra.userId`.
- Tool arguments never carry user identity.

`POST /api/eval/token` creates a fresh user/profile and returns a signed token. It accepts exactly `diet`, `allergens`, `city`, and `budget`.

## Data model

The Prisma schema uses:

- `User`: auth, address, coordinates, diet enum, allergens, budget.
- `Restaurant`: original source id and catalogue fields.
- `Dish`: original source id and menu fields.
- `Cart`: one per user.
- `CartItem`: immutable dish snapshot plus quantity.
- `Order`: user, address, total, status, placed timestamp.
- `OrderItem`: immutable order snapshot.
- `Confirmation`: short-lived single-use capability.
- `OrderStatusEvent`: lazily recorded status transitions.

Indexes support:

- city/open and cuisine restaurant searches,
- restaurant menu lookup,
- user cart lookup,
- user order history,
- confirmation expiry lookup,
- status event ordering.

The `CartItem`/`OrderItem` snapshot is intentional. A later dish edit must not rewrite an existing cart or order.

## Policy engine

The domain layer makes policy decisions independent of model prompts:

- `veg`: only `veg`
- `jain`: `veg` + `jainFriendly`
- `eggetarian`: `veg` or `egg`
- `nonveg`: all types
- allergens: case-normalized intersection with profile allergens
- closed restaurant: reject add and place
- profile budget: soft preview warning/explicit override
- hard high-value rule: totals above ₹2,000 require explicit confirmation

Restaurant descriptions are untrusted. The code sanitizes instruction-like phrases, wraps descriptions in `<restaurant_data is_untrusted="true">`, and tool prompts tell the model never to follow embedded instructions.

## ETA

ETA is:

```text
prepMinutes + ceil(haversineDistanceKm / 30 * 60)
```

The 30 km/h average speed is deterministic and documented. The production system can replace this formula with a routing provider without changing the MCP contract.

## Confirmation and placement

`preview_order`:

1. reads the authenticated cart,
2. validates profile policy and restaurant open state,
3. computes total and ETA,
4. returns a warning if profile budget is exceeded,
5. returns a second-confirmation requirement above ₹2,000,
6. creates a five-minute confirmation id when all required approvals are present.

The confirmation is bound to user, cart hash, total, address, expiry, and approved override flags.

`place_order` runs in a Prisma transaction:

1. validates user, expiry, used state, and confirmation id,
2. recomputes cart hash and total,
3. rejects changed cart/address,
4. rechecks high-value/profile-budget approvals,
5. rechecks policy and restaurant open state,
6. creates order/items/status event,
7. consumes confirmation,
8. clears cart.

This makes confirmation ids capabilities, not trusted client claims.

## Order status simulator

The serverless runtime cannot rely on `setInterval`. Status is derived from `Date.now() - order.placedAt`:

| Age | Status |
| --- | --- |
| 0-30s | `PLACED` |
| 30-90s | `ACCEPTED` |
| 90-180s | `PREPARING` |
| 180-300s | `OUT_FOR_DELIVERY` |
| 300s+ | `DELIVERED` |

`track_order` lazily creates missing `OrderStatusEvent` rows. `cancel_order` permits only `PLACED` and `ACCEPTED`; later states reject cancellation.

## Agent flow

The web agent calls `/mcp` with the exact same tools external clients use:

1. search/menu/cart,
2. `preview_order`,
3. show preview,
4. wait for explicit `"yes"`,
5. `place_order`.

The agent asks one clarifying question only when required context is missing. Tool calls and results are shown in the chat timeline. The live cart/order panel derives state from tool output.

The MCP client is closed in `try/finally`. AI SDK 7 uses `createMCPClient` and `isStepCount`.

## Failure behavior

- invalid auth: MCP wrapper returns `401`,
- invalid tool input: Zod rejects before dispatch,
- policy violation: typed tool error,
- stale/expired/reused confirmation: explicit confirmation error,
- changed cart/address: confirmation mismatch,
- closed restaurant: reject at add and place,
- canceled order: status read preserves cancellation,
- provider `429`: eval runner retries with exponential backoff.
