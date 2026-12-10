# GrenShop

GrenShop is a digital subscriptions, AI tool credits, and account keys storefront with direct USDT checkout (`BEP20`, `TRC20`, `ERC20`, `POLYGON`), a built-in customer USDT wallet, bilingual UI (`en` and `pt-BR`), and an operations admin console.

GrenShop operates as an independent digital reseller and is not affiliated with, endorsed by, or sponsored by any third-party AI or SaaS providers listed in the catalog.

## Features

- **Storefront and Catalog:** 8 product collections, brand filtering backed by static SVG brand marks (`public/brands/*.svg` and `simple-icons`) plus optional custom `imageUrl` artwork, search, price buckets, sorting, URL-synced pagination, and product detail pages with sibling plan/tier switchers, parsed specs/warranty/API endpoint metadata, and disclosure callouts.
- **USDT Checkout and Sandbox Mode:** Direct crypto invoicing via NOWPayments (`BEP20`, `TRC20`, `ERC20`, `POLYGON`) with QR codes and verified IPN webhook processing, plus a local `sandbox` payment provider with one-click payment simulation for development.
- **Customer USDT Wallet:** Reusable USDT balance for instant one-click checkout, crypto top-ups through the shared payment webhook pipeline, order-to-wallet refunds, and an immutable transaction ledger (`wallet_topups`, `wallet_transactions`).
- **Authentication and Order Tracking:** Passwordless Google OAuth and Telegram Login Widget via Better Auth (with account linking), plus guest order lookup by Order ID and delivery email.
- **Admin Console (`/[locale]/admin`):** Role-gated via `ADMIN_EMAILS` and `ADMIN_TELEGRAM_IDS`. Includes a manual fulfillment queue with one-click order-to-wallet refunds, digital code inventory management, live catalog feed sync/import, bulk catalog filtering/multi-select/editing, and wallet credit/debit controls.
- **Internationalization and Theming:** `next-intl` routing for English (`en`) and Brazilian Portuguese (`pt-BR`) with a scalable language dropdown and light/dark themes.

## Tech Stack

- **Framework:** Next.js 16.5.1 (App Router, TypeScript, standalone output), React 19
- **Styling:** Tailwind CSS v4
- **Database:** PostgreSQL 17, Drizzle ORM (`drizzle-orm`, `drizzle-kit`)
- **Authentication:** Better Auth (Google OAuth and custom Telegram login)
- **Localization:** `next-intl` (`en`, `pt-BR`)
- **Payments:** NOWPayments API and local Sandbox provider

## Local Development Setup

### Prerequisites

- Node.js 22+
- `pnpm` (via Corepack or global installation)
- PostgreSQL 17 reachable at `DATABASE_URL`

### Quickstart

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Copy `.env.example` to `.env` and configure at least `DATABASE_URL` and `BETTER_AUTH_SECRET` (a 32-byte random hex string). Keep `PAYMENT_PROVIDER=sandbox` and `NEXT_PUBLIC_PAYMENT_PROVIDER=sandbox` for local testing without NOWPayments credentials.

3. Push the Drizzle schema to PostgreSQL:

   ```bash
   pnpm db:push
   ```

4. Seed sample catalog products:

   ```bash
   pnpm db:seed
   ```

5. Start the development server:

   ```bash
   pnpm dev
   ```

   Open `http://localhost:3000` (redirects to `/en`).

## Available Scripts

| Script | Command | Description |
| :--- | :--- | :--- |
| `pnpm dev` | `next dev` | Start the Next.js development server |
| `pnpm build` | `next build` | Build the production application and typecheck |
| `pnpm start` | `next start` | Start the production Next.js server |
| `pnpm lint` | `next lint` | Run Next.js linting |
| `pnpm db:push` | `node --env-file=.env ./node_modules/drizzle-kit/bin.cjs push` | Push Drizzle schema changes to PostgreSQL |
| `pnpm db:seed` | `tsx --env-file=.env src/db/seed.ts` | Seed sample storefront products |
| `pnpm test:core` | `tsx --env-file=.env scripts/test-core.ts` | Run core verification suite |

## Environment Variables

Reference matching `.env.example`:

| Variable | Description |
| :--- | :--- |
| `DATABASE_URL` | PostgreSQL connection string (e.g. `postgresql://postgres:postgres@localhost:5432/grenshop`) |
| `BETTER_AUTH_URL` | Base URL used by Better Auth callbacks and session origin checks |
| `BETTER_AUTH_SECRET` | 32-byte random hex secret for signing Better Auth sessions |
| `PAYMENT_PROVIDER` | Server-side payment provider (`sandbox` or `nowpayments`) |
| `NEXT_PUBLIC_PAYMENT_PROVIDER` | Client-side mirror of `PAYMENT_PROVIDER` (`sandbox` or `nowpayments`) |
| `NEXT_PUBLIC_APP_URL` | Public origin URL of the storefront |
| `NOWPAYMENTS_API_KEY` | NOWPayments API key (required when `PAYMENT_PROVIDER=nowpayments`) |
| `NOWPAYMENTS_IPN_SECRET` | NOWPayments IPN secret used to verify payment webhook signatures |
| `GOOGLE_CLIENT_ID` | Optional Google OAuth client ID for Google sign-in |
| `GOOGLE_CLIENT_SECRET` | Optional Google OAuth client secret for Google sign-in |
| `TELEGRAM_BOT_TOKEN` | Optional Telegram bot token for Telegram Login verification |
| `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` | Optional public Telegram bot username for the login widget |
| `ADMIN_EMAILS` | Comma-separated list of user emails granted access to `/admin` |
| `ADMIN_TELEGRAM_IDS` | Comma-separated list of Telegram user IDs granted access to `/admin` |

## Docker Deployment

The repository includes `Dockerfile` (multi-stage `node:22-alpine` standalone build) and `docker-compose.yml` (`postgres:17-alpine` + `web` on port `3000`):

1. Create `.env` from `.env.example` and set production secrets (optionally export `POSTGRES_PASSWORD` for the Compose Postgres service).
2. Build and start the stack:

   ```bash
   docker compose up -d --build
   ```

Notes:
- The `postgres` service in `docker-compose.yml` is internal to the Compose network (port `5432` is not published to the host by default), and `web` connects via `postgresql://postgres:${POSTGRES_PASSWORD:-postgres}@postgres:5432/grenshop`.
- Ensure your target PostgreSQL database has the Drizzle schema pushed (`pnpm db:push`) and optional seed data loaded (`pnpm db:seed`) before serving traffic.

## Project Structure

```text
src/
  app/
    [locale]/            Localized pages (storefront, product detail, checkout, orders, wallet, guide, policies, auth, admin)
    api/                 REST routes (products, orders, wallet, payments/sandbox webhooks, auth, admin operations)
  components/            UI components (CatalogShelf, BrandMark, ProductArtwork, WalletClient, AdminClient, SiteHeader, etc.)
  db/                    Drizzle schema, database client, and seed script
  i18n/                  next-intl routing and request config
  lib/
    payments/            NOWPayments and Sandbox provider integrations + webhook verification
    wallet/              Atomic wallet balance, top-up, checkout, and refund services
    fulfillment/         Order fulfillment helpers
    *.ts                 Auth, catalog metadata/sync/import, admin bulk helpers, formatting
messages/                Translation dictionaries (en.json, pt-BR.json)
public/brands/           Static SVG brand marks
scripts/test-core.ts     Core automated verification tests
DESIGN.md                Visual design and UI tokens reference
PRODUCT.md               Product and operational specifications
```

## Testing and Verification

Run the core test suite (covers money math, webhook signature verification, DB idempotency, bulk catalog edits, storefront metadata parsing, and wallet transactions):

```bash
pnpm test:core
```

Run a full production build and typecheck:

```bash
pnpm build
```
