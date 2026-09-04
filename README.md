# Auryn Management

Event management app: customers, orders, events, and invoice files — on Cloudflare Workers, D1, and R2.

## Stack
- Cloudflare Worker (Hono API) + React/Vite SPA, built and served together via `@cloudflare/vite-plugin`
- D1 (SQLite) for data, via Drizzle ORM
- R2 for uploaded invoice files
- Email + password auth, sessions stored in D1

## First-time setup

1. Install dependencies:
   ```
   npm install
   ```

2. Log into Cloudflare and create the real resources (only needed once, and only for deploying — local dev works without this):
   ```
   npx wrangler login
   npx wrangler d1 create auryn-db
   npx wrangler r2 bucket create auryn-invoices
   ```
   Copy the `database_id` from the `d1 create` output into `wrangler.jsonc`.

3. Generate and apply the database schema (local dev DB, simulated by Wrangler — no Cloudflare account needed for this step):
   ```
   npm run db:generate
   npm run db:migrate:local
   ```

4. Start the dev server (runs the Worker, D1, and R2 locally):
   ```
   npm run dev
   ```
   Open the printed local URL. The first visit prompts you to create the initial admin account.

## Deploying

```
npm run db:migrate:remote
npm run deploy
```

## Phase 2 — not yet wired up

Two integrations are scoped but stubbed (see `src/api/integrations/`) because they need credentials only you can provide:

- **Gmail Calendar sync** — create a Google Cloud project + OAuth client with the Calendar scope, connected to the team Gmail account. Once you have a client id/secret/refresh token, they get set as Worker secrets (`npx wrangler secret put GOOGLE_CLIENT_ID`, etc.) and `syncEventToCalendar` gets implemented and called from the events route.
- **Green Invoice / Morning** — get an API key from your account. Once available, set it as a Worker secret and `createInvoiceForOrder` gets implemented, triggered when an order's status moves to "Send Invoice".

## Notes on data model
- Order totals (event count, price excl./incl. VAT) are computed live from the order's events, not stored — they can never drift out of sync.
- VAT is fixed at 18% (`src/shared/constants.ts`); event `priceInclVat` is computed and stored at save time so historical events keep their original amount if the rate ever changes.
- `orders.customerId` is required — this was inferred (not explicitly in the original spec) since an order needs a customer to invoice against. Flag it if that's wrong.
