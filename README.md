# Auryn Management

Event management app: customers, orders, events, and invoice files — on Cloudflare Workers, D1, and R2.

**Live**: https://auryn-management.guy-42c.workers.dev

## Stack
- Cloudflare Worker (Hono API) + React/Vite SPA, built and served together via `@cloudflare/vite-plugin`
- D1 (SQLite) for data, via Drizzle ORM
- R2 for uploaded invoice files
- Email + password auth, sessions stored in D1

## Pages
- **Orders** (`/orders`) — list with quick status chips, source/customer/name filters, defaults to orders with an upcoming event (toggle off to see everything). Create/edit an order at `/orders/new` and `/orders/:id`, including its dynamic events section (add/remove event rows inline, live 18% VAT calc) and invoice uploads.
- **Events** (`/events`) — every event across all orders in one table, joined with order/customer. Defaults to upcoming-only (date filter can be cleared to search past events), sortable nearest/oldest, editable inline (status, date/time, type, content, duration, price) without leaving the page.
- **Customers** (`/customers`) — list + detail page with each customer's contacts.
- **Event Content** (`/settings/event-content`) — the reusable content catalog events pick from (name + language).
- **Users** (`/settings/users`, admin only) — staff accounts and roles.
- **Reports** (`/reports`) — annual income dashboard: net revenue earned (Complete, Invoice Sent + Payment Received, after commission) vs. total pipeline, a monthly bar chart, and breakdowns by status and by customer. Year is selectable from a dropdown.

## First-time setup

1. Install dependencies:
   ```
   npm install
   ```

2. Log into Cloudflare and create the real resources (only needed once, and only for deploying — local dev works without this). **Production already has these** (`auryn-db` / `auryn-invoices`, IDs in `wrangler.jsonc`) — this is only for standing up a separate environment:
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

   Local D1/R2 state lives in `~/.auryn-management/wrangler-state` (override with `AURYN_LOCAL_STATE`), not in the project's `.wrangler/` folder: antivirus folder protection (e.g. Norton Data Protector on Desktop) silently blocks workerd from writing there, which shows up as local-D1 `SQLITE_READONLY` / "internal error". Use `npm run db:local -- --command "SELECT ..."` for ad-hoc local queries so they hit the same state.

## Deploying

```
npm run db:migrate:remote
npm run deploy
```

## Secrets & credentials

API keys, client secrets, and tokens (Google OAuth, Green Invoice, etc.) are **never** pasted into a chat/AI session and never committed to git. There are two places they live instead:

- **Local dev**: copy `.dev.vars.example` to `.dev.vars` (gitignored) and fill in real values yourself in a text editor. `wrangler dev` / `vite dev` read it automatically and expose the values as `env.*` bindings.
- **Production (the real deployed Worker)**: run `npx wrangler secret put <NAME>` yourself in your own terminal — it prompts for the value interactively, so it's typed straight into Cloudflare and never appears in this conversation or in any file. Example: `npx wrangler secret put GOOGLE_CLIENT_ID`. It must be a real interactive terminal: run through Claude Code's `!` prefix it gets no prompt and silently uploads an **empty** secret (while still printing "Success").

Once secrets are in place, the code that reads them (e.g. `src/api/integrations/calendar.ts`) is wired up as a normal code change — no need to ever type the secret values themselves anywhere Claude can see.

## Integrations

- **Gmail Calendar sync** (`src/api/integrations/calendar.ts`, `src/api/lib/calendarSync.ts`) — live in production. Creating/editing/deleting an event keeps a linked Google Calendar event in sync (only when a calendar-relevant field actually changes), plus a second "Leave for event" travel event when `transportMinutes > 0`. Needs `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` (see "Secrets & credentials" above).
  - Writes to the primary calendar of **liadcompanyevents@gmail.com** (Google Cloud project `1098026195340`). The OAuth app must stay **"In production"** (Google Auth Platform → Audience): in "Testing" its refresh tokens expire after 7 days. Publishing requires a homepage and privacy policy URL — the app's `/privacy` page (`public/privacy.html`) serves that purpose.
  - A failed sync is recorded in `events.calendar_sync_error` and shown as a **"⚠ Not in calendar · Retry"** badge on the Events list and order page (hover for Google's error, click to retry via `POST /api/events/:id/calendar-sync`). A failed event also re-syncs on its next edit.
  - If the badge shows `invalid_grant`, the refresh token was revoked (or unused for 6 months): generate a new one in [OAuth Playground](https://developers.google.com/oauthplayground) (gear → own credentials, scope `https://www.googleapis.com/auth/calendar`, sign in as liadcompanyevents@gmail.com), update it in `.dev.vars` and via `wrangler secret put`, then click Retry on affected events. `credentials are not configured` means a secret is missing or empty.
- **Green Invoice / Morning** (`src/api/integrations/greenInvoice.ts`) — live. `POST /api/orders/:id/billing-invoices` creates a real document (via `createInvoiceForOrder`, type/description from `customers.documentType`) for a staff-chosen subset of an order's `Complete` events, and `POST /api/billing-invoices/:id/mark-paid` marks one paid — see "Billing model" below. Needs `GREEN_INVOICE_GRANT_TYPE`, `GREEN_INVOICE_CLIENT_ID`, `GREEN_INVOICE_CLIENT_SECRET` (there's no sandbox for this API — it always hits the real account).

## Billing model
Order and event status are independent and mean different things:
- **Order status** (`Lead → Invited → Canceled`) is manual pipeline tracking only. Setting an order to `Invited` cascades every `Lead` event on it to `Invited`; a new event added to an already-`Invited` order starts at `Invited` too. `Canceled` is blocked once any event on the order is `Complete` or later.
- **Event status** (`Lead → Invited → Complete → Invoice Sent → Payment Received`, or `Canceled`) starts at `Lead` automatically and is only ever moved to `Invited`/`Complete` by staff (`Canceled` is also manual, but blocked once the event has an invoice). `Invoice Sent` and `Payment Received` are system-only — set automatically when an event is included in a created invoice, and when that invoice is marked paid.
- **Billing** is its own record (`billing_invoices`), covering a staff-chosen subset of an order's `Complete` events — not the whole order at once. Create one from the order page ("Create invoice"), mark it paid from there too. An order's `Billing complete` badge only lights up once every one of its non-canceled events has been paid.
- A `Canceled` event is dropped everywhere: order totals/event counts, the billing-complete check, and Reports.

## Notes on data model
- Order totals (event count, price excl./incl. VAT) are computed live from the order's events, not stored — they can never drift out of sync.
- VAT is fixed at 18% (`src/shared/constants.ts`); event `priceInclVat` is computed and stored at save time so historical events keep their original amount if the rate ever changes.
- `orders.customerId` is required — this was inferred (not explicitly in the original spec) since an order needs a customer to invoice against.
- `customers.taxId` is optional (not mandatory), per a later change from the initial spec.
- Reports' "revenue earned" = events with status `Complete`, `Invoice Sent` or `Payment Received` (i.e. delivered, whether or not invoiced/paid yet — an interim definition that may change); the KPI tile also breaks out how many of those are specifically `Payment Received` (actually paid).
- All Reports amounts are **net of the customer's commission** (agency fee), computed with the same `applyCommission` used for invoice line prices — using each customer's *current* rate.

## Historical data import
Legacy order/event data (Airtable CSV export) was imported directly into D1 via `wrangler d1 execute`. A handful of customers created during that import have placeholder emails (`*.@placeholder.invalid`) because the source export had no real contact info for them — worth replacing with real addresses from the Customers page when known.
