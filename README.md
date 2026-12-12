# GrenShop

GrenShop is a digital subscriptions, AI tool credits, and account keys storefront with admin-configurable crypto checkout (defaulting to `USDT` and `USDC` on `BEP20`), a built-in customer USDT wallet, an eight-language UI, and an operations admin console.

GrenShop operates as an independent digital reseller and is not affiliated with, endorsed by, or sponsored by any third-party AI or SaaS providers listed in the catalog.

## Features

- **Storefront and Catalog:** 8 product collections, brand filtering backed by static SVG brand marks (`public/brands/*.svg` and `simple-icons`) plus optional custom `imageUrl` artwork, search, price buckets, sorting, URL-synced pagination, and product detail pages with sibling plan/tier switchers, parsed specs/warranty/API endpoint metadata, and disclosure callouts.
- **Dynamic Crypto Checkout & Sandbox Mode:** Admin-managed crypto token & network registry (`payment_methods`, defaulting to `USDT BEP20` and `USDC BEP20`) synced live across storefront checkout, wallet top-ups, settlement tables, and the Telegram bot. Supports direct invoicing via NOWPayments (with hardened `finished` settlement + `pay_amount` verification) or local `sandbox` simulation.
- **Customer USDT Wallet:** Reusable USDT balance for instant one-click checkout, crypto top-ups through the shared payment webhook pipeline, order-to-wallet refunds, and an immutable transaction ledger (`wallet_topups`, `wallet_transactions`).
- **Authentication and Order Tracking:** Passwordless Google OAuth and Telegram Login Widget via Better Auth (with account linking), plus guest order lookup by Order ID and delivery email.
- **Admin Console (`/[locale]/admin`):** Role-gated via `ADMIN_EMAILS` and `ADMIN_TELEGRAM_IDS`. Includes a manual fulfillment queue with one-click order-to-wallet refunds, digital code inventory management, live catalog feed sync/import, bulk catalog filtering/multi-select/editing, wallet credit/debit controls, Canboso supplier controls, Crypto Networks management (add presets/custom coins, enable/disable, edit, remove), a dedicated **Telegram Bot** settings tab (live user/subscriber stats, webhook/command sync, maintenance mode, welcome banners, support handle, extra admin IDs, stock-alert & DM notification toggles, and announcement broadcasts), and **Channel Automation** (multi-channel scheduler, up to 10,000 bulk CSV/JSON queued posts, rich photo/video/document attachments & live post preview, multi-button CTA builder, live product price/stock templates with bot deep links, OOS auto-skip, and automatic daily product spotlights).
- **Canboso Supplier API Integration:** Supports all 3 Canboso Buyer API v2.3.0 product types (`account`, `slot` / `slot_chatgpt_business`, and `upgrade_account`), configurable retail markup % (default 35%) + minimum profit floor (default $0.50) with per-product `priceLocked` protection, two-phase idempotent fulfillment (`Idempotency-Key`), supplier order status sync, live USD supplier balance + configurable low-balance alerts, and a `429 Retry-After` rate-limit circuit breaker.
- **Telegram Bot, Mini App & Proactive Notifications:** Eight-language Telegram bot (`@grenshopify_bot`) plus native mobile-first **Telegram Mini App (`/[locale]/tg`)** with official `initData` HMAC auto-sign-in, Shop / Wallet / Orders bottom navigation, compact Wallet & dynamic crypto QR checkout, direct **In-Bot Live Stock & Restock Alerts** (with retail prices, added quantities, min-added threshold, per-product cooldown, >5-item digest, and `/alerts` mute/unmute toggle), opt-in **"Notify Me"** back-in-stock alerts on sold-out items, `/admin` supplier controls, `@GrenShopSupport` direct support link, proactive admin alerts, and buyer DMs on delivery, top-ups, and refunds.
- **Internationalization and Theming:** The storefront and Telegram Mini App use `next-intl` routing, a language picker, and light and dark themes. Persian uses right-to-left layout.

## Tech Stack

- **Framework:** Next.js 16.5.1 (App Router, TypeScript, standalone output), React 19
- **Styling:** Tailwind CSS v4
- **Database:** PostgreSQL 17, Drizzle ORM (`drizzle-orm`, `drizzle-kit`)
- **Authentication:** Better Auth (Google OAuth and custom Telegram login)
- **Localization:** `next-intl` supports English (`en`, default), Vietnamese (`vi`), Simplified Chinese (`zh`), Russian (`ru`), Korean (`ko`), Persian (`fa`), Hindi (`hi`), and Brazilian Portuguese (`pt-BR`).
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

4. Start the development server (runs both the Next.js web app and Telegram bot polling together when `TELEGRAM_BOT_TOKEN` is configured):

   ```bash
   pnpm dev
   ```

   Open `http://localhost:3000` (redirects to `/en`). To run only the web server without bot polling, use `pnpm dev:web`.

5. To populate the catalog, configure `CANBOSO_API_KEY` and run the Canboso catalog sync from Admin.

## Available Scripts

| Script | Command | Description |
| :--- | :--- | :--- |
| `pnpm dev` | `node --env-file=.env scripts/dev.mjs` | Start Next.js dev server and Telegram bot polling together |
| `pnpm dev:web` | `next dev` | Start only the Next.js development server |
| `pnpm bot:dev` | `tsx --env-file=.env scripts/bot-polling.ts` | Start only the Telegram bot in long-polling mode |
| `pnpm build` | `next build` | Build the production application and typecheck |
| `pnpm start` | `next start` | Start the production Next.js server |
| `pnpm lint` | `next lint` | Run Next.js linting |
| `pnpm db:push` | `node --env-file=.env ./node_modules/drizzle-kit/bin.cjs push` | Push Drizzle schema changes to PostgreSQL |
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
| `TELEGRAM_BOT_TOKEN` | Optional Telegram bot token for Telegram Login, the storefront bot, and DM alerts |
| `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` | Public Telegram bot username for deep links and login widget (default: `grenshopify_bot`) |
| `ADMIN_EMAILS` | Comma-separated list of user emails granted access to `/admin` |
| `ADMIN_TELEGRAM_IDS` | Comma-separated list of Telegram user IDs granted access to `/admin` and admin alerts |
| `CANBOSO_API_KEY` | Optional Canboso Buyer API key (`tgb_...`) for live catalog sync, balance checks, and automated fulfillment |
| `TELEGRAM_WEBHOOK_SECRET` | 32-byte random hex secret verifying `X-Telegram-Bot-Api-Secret-Token` on `POST /api/telegram/webhook` |
| `TELEGRAM_REQUIRED_CHANNELS` | Optional fallback list of comma-separated public channel handles. Once you first save **Admin → Telegram Bot → Required channels**, the database list takes precedence, even if it is empty. |
| `CRON_SECRET` | Optional bearer/header secret authorizing external cron calls to `GET/POST /api/cron/catalog-sync` |
| `NEXT_PUBLIC_TELEGRAM_SUPPORT_USERNAME` | Telegram support handle shown in the bot Support/Help menu (default: `GrenShopSupport`) |

### Required Telegram channels

After updating the PostgreSQL schema (`pnpm db:push`), open **Admin → Telegram Bot → Required channels**. Add the storefront bot as an admin in each public channel, then add its `@handle` or `t.me` link and save. GrenShop checks the bot’s access to each active channel before saving. To pause a channel, clear **Required** and save; to turn the gate off entirely, pause or remove every channel and save. The bot uses the saved list on the next request, without a restart. Orders, wallet, and support stay open, and the website, Mini App, and scheduled channel posts are unaffected.

### Telegram Free Drops

Update the schema with `pnpm db:push` before deploying. In **Admin → Channels**, connect an active public channel and grant the storefront bot permission to post as an admin. Then open **Admin → Free Drops** to write an announcement, add a separate download description and custom claim label, attach a private file (up to 25 MB), and optionally add up to 10 public photos or MP4 videos (40 MB total). Files upload on selection with individual progress and retry controls. Save the draft after uploads finish and publish when ready. The announcement and download description support bold, italic, code, underline, and strikethrough.

Telegram receives multiple public attachments as one native photo/video album. Telegram chooses the tile layout, and side-by-side video tiles use click-to-play in Telegram Desktop. The caption has up to 1,024 characters including the claim link and any deadline. Albums use a link in the caption. Text-only and single-attachment posts have a claim button. The bot checks membership in the drop’s channel on each claim and sends the file only in private chat.

Set **Claim window (minutes)** for a limited-time drop. Telegram shows the deadline, and the bot closes claims automatically once the window ends. In Admin, **Pause claims** closes claims and preserves the post. **Delete drop** closes claims, removes the original Telegram post, and deletes the Admin record. If Telegram refuses deletion (for example, on a post over 48 hours old), or the drop predates complete album tracking, remove the original in Telegram and confirm in Admin. Drops use the channel’s notification settings. Store uploads on a writable persistent mount shared by the web and bot processes (`TELEGRAM_MEDIA_DIR`, default `data/channel-media`) and back it up along with PostgreSQL.

## Docker Deployment

The repository includes `Dockerfile` (multi-stage `node:22-alpine` standalone build) and `docker-compose.yml` (`postgres:17-alpine` + `web` on port `3000`):

1. Create `.env` from `.env.example` and set production secrets (optionally export `POSTGRES_PASSWORD` for the Compose Postgres service).
2. Build and start the stack:

   ```bash
   docker compose up -d --build
   ```

Notes:
- The `postgres` service in `docker-compose.yml` is internal to the Compose network (port `5432` is not published to the host by default), and `web` connects via `postgresql://postgres:${POSTGRES_PASSWORD:-postgres}@postgres:5432/grenshop`.
- Push the Drizzle schema to the target PostgreSQL database (`pnpm db:push`), then sync the Canboso catalog from Admin before serving traffic.
- **Telegram Bot in Production:** With `NEXT_PUBLIC_APP_URL=https://yourdomain.com` and `TELEGRAM_WEBHOOK_SECRET` set, open **Admin → Telegram Bot** and click **Register HTTPS Webhook** to point Telegram at `https://yourdomain.com/api/telegram/webhook` (no separate bot process needed). All bot behavior, stock alerts, DM toggles, maintenance mode, and announcements can be configured directly from that tab. For local development without an HTTPS tunnel, use `pnpm dev` or `pnpm bot:dev` for long-polling.

## Project Structure

```text
src/
  app/
    [locale]/            Localized pages (storefront, product detail, checkout, orders, wallet, guide, policies, auth, admin)
    api/                 REST routes (products, orders, wallet, payments/sandbox webhooks, Telegram webhook, auth, admin suppliers/telegram)
  components/            UI components (CatalogShelf, BrandMark, ProductArtwork, WalletClient, AdminClient, SiteHeader, etc.)
  db/                    Drizzle schema, database client, and seed script
  i18n/                  next-intl routing and request config
  lib/
    payments/            NOWPayments and Sandbox provider integrations + webhook verification
    wallet/              Atomic wallet balance, top-up, checkout, and refund services
    orders/              Shared crypto order creation and validation
    suppliers/           Canboso Buyer API v2.3.0 client, markup math, and rate-limit guard
    telegram/            Telegram Bot API client, bilingual i18n, bot router, user/session helpers, and DM alerts
    fulfillment/         Local code-pool, Canboso API fulfillment, and manual dispatch helpers
    *.ts                 Auth, catalog metadata/sync/import, admin bulk helpers, formatting
messages/                Translation dictionaries for all eight locales
public/brands/           Static SVG brand marks
scripts/
  dev.mjs                Unified local launcher (Next.js dev + Telegram bot poller)
  bot-polling.ts         Standalone Telegram bot long-polling runner
  test-core.ts           Core automated verification tests
DESIGN.md                Visual design and UI tokens reference
PRODUCT.md               Product and operational specifications
```

## Testing and Verification

Run the core test suite (covers money math, webhook signature verification, DB idempotency, bulk catalog edits, storefront metadata parsing, wallet transactions, Canboso supplier integration, Telegram alerts, and bot flows):

```bash
pnpm test:core
```

Run a full production build and typecheck:

```bash
pnpm build
```
