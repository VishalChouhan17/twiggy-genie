# Twiggy Genie

Twiggy Genie is a single Next.js App Router application that combines:

- a commerce backend backed by Neon Postgres + Prisma,
- an authenticated MCP server mounted at `/mcp`,
- a streaming web agent that calls the exact MCP endpoint,
- server-side diet, allergen, budget, confirmation, and order-lifecycle guardrails.

The app uses Node 22+, `mcp-handler@^2`, `@modelcontextprotocol/server@^2`, Zod 4, Vercel AI SDK 7, `@ai-sdk/mcp`, and `@ai-sdk/google`.

## Live contract

The MCP endpoint is:

```text
https://YOUR_DOMAIN/mcp
```

Every MCP request requires:

```http
Authorization: Bearer <token>
```

Create a fresh test profile and token:

```bash
curl -X POST https://YOUR_DOMAIN/api/eval/token \
  -H 'content-type: application/json' \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

The response is:

```json
{"token":"..."}
```

The token is usable in MCP Inspector, Cursor, Claude Desktop, or another Streamable HTTP MCP client.

## MCP tools

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Search profile-safe restaurants/dishes |
| `get_menu` | Read a menu with policy flags |
| `add_to_cart` | Add a safe dish to the user's cart |
| `view_cart` | Read the current cart and budget warning |
| `preview_order` | Calculate total/ETA and create a confirmation id |
| `place_order` | Consume a valid confirmation id and place the order |
| `track_order` | Derive and read order status |
| `cancel_order` | Cancel only while `PLACED` or `ACCEPTED` |

Tool arguments never contain a user id. The authenticated user id comes from `ctx.http?.authInfo`.

## Confirmation flow

The agent must use this sequence:

1. Search/menu/cart tools.
2. Call `preview_order`.
3. Show the complete preview.
4. Wait for explicit `"yes"`.
5. Call `place_order(confirmation_id)`.

`preview_order` creates a short-lived, single-use server record bound to:

- user id,
- cart hash,
- total,
- address,
- expiry,
- approved profile-budget override,
- approved high-value confirmation.

`place_order` atomically rejects expired, reused, mismatched, or altered confirmations. A cart change creates a new hash and invalidates the preview.

Totals above ₹2,000 always require a second explicit high-value confirmation in code. Profile budget exceedance is a soft warning; `add_to_cart` remains available and preview requires an explicit profile-budget override.

## Local setup

Requirements:

- Node 22+
- a Neon Postgres database

```bash
npm install
cp .env.example .env.local
npm run prisma:migrate
npm run db:seed
npm run dev
```

Set:

```env
DATABASE_URL=
JWT_SECRET=
GOOGLE_GENERATIVE_AI_API_KEY=
GOOGLE_AI_MODEL=gemini-4-hydrogen
APP_URL=http://localhost:3000
MCP_RESOURCE_URL=http://localhost:3000/mcp
```

The model names are configurable. Verify current Google AI Studio free-tier availability before a production launch.

## Dataset and seed

The source dataset is copied into `data/`:

- `restaurants.json`: 120 restaurants
- `dishes.json`: 3,000 dishes
- `intents.json`: 40 evaluation intents

The seed is idempotent and preserves original ids (`R001`, `D0001`). It upserts restaurants/dishes and does not change user carts or orders.

## Tests

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

The domain tests cover:

- all four diet enum mappings,
- allergen normalization,
- soft profile-budget override,
- hard ₹2,000 confirmation,
- timestamp-derived order lifecycle,
- cancellation rules,
- prompt-injection sanitization,
- deterministic ETA.

## Evals

Run against a live deployment:

```bash
APP_URL=https://YOUR_DOMAIN npm run evals
```

The runner:

- reads `data/intents.json`,
- creates a fresh eval profile/token per intent,
- calls the live `/mcp` endpoint through `@ai-sdk/mcp`,
- retries `429`/rate-limit failures with exponential backoff,
- delays between intents,
- checkpoints `eval-results/checkpoint.json` after every intent,
- resumes interrupted runs,
- writes `eval-results/results.json`.

Run at least 25 intents for the submission. The README should be updated with the resulting honest task-success, constraint-violation, tool-call, latency, and cost metrics.

## Deploy

1. Create a fresh public GitHub repository.
2. Push this project.
3. Import it into Vercel.
4. Add a Neon Postgres database and set `DATABASE_URL`.
5. Set `JWT_SECRET`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GOOGLE_AI_MODEL`, `APP_URL`, and `MCP_RESOURCE_URL`.
6. Run `npm run prisma:migrate` and `npm run db:seed` against the production database.
7. Deploy and verify `/api/eval/token`, `/mcp`, and the web chat.

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md).
