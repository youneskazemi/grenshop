<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

---

## GrenShop Project Context & Session Briefing

Read this section at the start of every new session to understand what GrenShop is, what is already built, the non-negotiable engineering invariants, and where the roadmap stands.

### 1. Product & Stack
- **Brand:** GrenShop ("Your Digital World, Simplified.") — independent digital marketplace for AI/software subscriptions, API credits, gift cards, and vouchers settled in admin-configured crypto tokens & networks (default: `USDT BEP20`, `USDC BEP20`).
- **Telegram Handles:** Storefront Bot `@grenshopify_bot` · Support `@GrenShopSupport` (`https://t.me/GrenShopSupport`).
- **Stack:** Next.js 16.5.1 (App Router, TypeScript, `output: "standalone"`), React 19, Tailwind CSS v4, PostgreSQL 17 + Drizzle ORM (`src/db/schema.ts`), Better Auth (Google OAuth + Telegram Login Widget with account linking, no password registration), `next-intl` (8 locales: `en` default, `vi`, `zh`, `ru`, `ko`, `fa` RTL, `hi`, `pt-BR`, with `country-flag-icons`), NOWPayments + Sandbox payment provider.

### 2. Current Implementation Status (Completed & Verified)
1. **Storefront, Checkout & Dynamic Payment Methods (`src/app/[locale]/`, `src/components/`, `src/lib/catalog.ts`, `src/lib/orders/create.ts`, `src/lib/payments/`):**
   - 8 product collections (`COLLECTION_ORDER` in `src/lib/product-catalog-meta.ts`), brand filters (`public/brands/*.svg` + `simple-icons`), price buckets, sorting, pagination, sibling plan switchers, and parsed specs/warranty/VPN/API metadata.
   - Shared `createCryptoOrder` (`src/lib/orders/create.ts`) and `createAndPayOrderWithWallet` (`src/lib/wallet/service.ts`).
   - Admin-managed `payment_methods` table (`src/lib/payments/methods.ts`, `src/lib/payments/presets.ts`, `GET /api/payment-methods`, `GET/POST/PATCH/DELETE /api/admin/payment-methods`, and `AdminPaymentMethodsPanel.tsx`): lets admins add, edit, enable/disable, or remove crypto tokens and chains (defaulting to **USDT BEP20** and **USDC BEP20** enabled). Changes sync live to product checkout, wallet top-ups, homepage/guide tables, and `@grenshopify_bot`.
   - Hardened `NowPaymentsProvider` (`src/lib/payments/nowpayments.ts`): fulfills only on `"finished"` (treats `"confirmed"`/`"confirming"`/`"sending"` as `"confirming"`) and compares `actually_paid` against `pay_amount` so both stablecoins and volatile coins settle accurately.
2. **Customer USDT Wallet (`src/lib/wallet/service.ts`, `src/app/[locale]/wallet/`):**
   - Atomic balance deductions/credits (`FOR UPDATE`), `wallet_topups` via shared payment webhook pipeline, order-to-wallet refunds (`refundOrderToWallet`), and immutable `wallet_transactions` ledger.
3. **Canboso Buyer API v2.3.0 Integration (`src/lib/suppliers/canboso.ts`, `src/lib/fulfillment/canboso.ts`, `src/lib/catalog-import.ts`, `src/lib/catalog-sync.ts`):**
   - Supports all 3 Canboso product types (`account`, `slot` / `slot_chatgpt_business`, `upgrade_account`) and nullable `availability.available`.
   - Configurable global markup (`markupPercent = 35`, `minProfitCents = 50` = $0.50 floor) via `computeRetailPriceCents`, with `priceLocked` protection and non-destructive sync (preserves custom `category`, `featured`, `imageUrl`, and PT copy).
   - Two-phase automated fulfillment (`fulfillCanbosoOrder`) with deterministic `Idempotency-Key: grenshop-${orderId}`, immediate persistence of `delivery.accounts[]`, and `syncCanbosoOrderStatus` for `waiting_seller` orders.
   - `429 Retry-After` circuit breaker + response caches (`products` 30s, `balance` 60s, `orders` 15s) to prevent escalating 1m→6h supplier penalties.
   - Admin panel (`src/app/api/admin/suppliers/canboso/route.ts`, `src/components/AdminClient.tsx`, `src/components/AdminCatalogTable.tsx`): markup config, live USD balance, low-balance threshold (`lowBalanceThresholdCents`, default $20.00), catalog sync, price unlock, and retry/sync order actions.
4. **Telegram Bot & Proactive Notifications (`src/lib/telegram/`):**
   - **Notifications (`src/lib/telegram/notify.ts`, `src/lib/telegram/stock-alerts.ts`):** Low-balance admin alerts (6h cooldown, resets above threshold), Canboso failure alerts, `underpaid` / new `manual_pending` admin alerts, buyer DMs on order delivery, wallet top-ups, and refunds, **Live In-Bot Stock & Restock Alerts** sent directly inside `@grenshopify_bot` to opted-in `telegram_bot_sessions` users (`stockAlertsOptIn = true`, toggleable via `/alerts` or `sa:on`/`sa:off`, auto-muted on HTTP `403`, with min-added threshold, per-product cooldown, and >N-item digest), plus per-product `"Notify Me"` (`product_restock_subscriptions`, `rn:`/`ru:`) alerts for sold-out items.
   - **Storefront Bot (`src/lib/telegram/bot.ts`, `api.ts`, `i18n.ts`, `user.ts`, `config.ts`):** Eight locales shared with the storefront, persistent reply keyboard + edit-in-place inline menus, synced 1:1 with website catalog/pricing/wallet/orders, supports Wallet & dynamic crypto QR PNG checkout across all 3 Canboso types, `/admin` controls (`ADMIN_TELEGRAM_IDS` + DB `adminTelegramIds`), `@GrenShopSupport` default / DB-overridable support handle, `@grenshopify_bot` default handle (`src/lib/public-links.ts`), maintenance mode, custom EN/PT-BR welcome banner, and persistent wizard state in `telegram_bot_sessions`.
   - **Dedicated Bot Admin Tab (`src/components/AdminTelegramBotPanel.tsx`, `telegram_bot_config` table):** Manage every bot setting from **Admin → Telegram Bot** (live user/subscriber stats, webhook registration & command sync, maintenance pause/notice, support handle, fallback locale, extra admin Telegram IDs, home welcome banners, granular stock-alert event toggles & thresholds, individual Admin/Buyer DM toggles, and a localized announcement broadcaster with admin preview).
   - **Telegram Channel Automation & Scheduler (`src/lib/telegram/channel-scheduler.ts`, `channel-media.ts`, `telegram_channels`, `telegram_channel_posts`, `AdminChannelAutomationPanel.tsx`):** Connect multiple Telegram channels where `@grenshopify_bot` is Admin, manage per-channel daily time slots + IANA timezones, create single posts or bulk-import up to **10,000 posts** (CSV/JSON/`---` blocks) into channel slots or fixed intervals, attach uploaded photos/videos/documents (`data/channel-media/`, `/api/admin/telegram/channels/upload`) or external URLs with a live Telegram post preview & multi-button builder, substitute live product `{{price}}`/`{{stock}}`/`{{bot_url}}` variables with 1-tap `@grenshopify_bot?start=p_<id>` deep-link buttons, auto-skip out-of-stock products, auto-publish catalog Product Spotlights during quiet windows, and execute via `GET/POST /api/cron/telegram-scheduler` (1 min cron in prod, 30s loop in `scripts/bot-polling.ts`).
   - **Telegram Mini App (`src/app/[locale]/tg/page.tsx`, `src/components/TelegramMiniApp.tsx`, `src/lib/telegram/webapp-sdk.ts`, `src/lib/telegram-auth.ts`):** Mobile-first Storefront Mini App inside `@grenshopify_bot` (`/[locale]/tg`) with official Telegram WebApp `initData` HMAC verification (`HMAC_SHA256("WebAppData", botToken)`), Better Auth `bearer()` + SameSite=None iframe session support, deep-link opening (`start_param` `p_<id>` / `s_<slug>`), native `BackButton` + `HapticFeedback` + theme sync, Shop / Wallet / Orders bottom navigation, 1-tap Wallet & dynamic Crypto QR checkout across all 3 Canboso types, live orders vault (`GET /api/orders/mine`), and 1-click **Attach Mini App Menu Button** (`setChatMenuButton`) in Admin → Telegram Bot.
   - **Required Channels:** **Admin → Telegram Bot → Required channels** manages the chat bot’s required public channels in `telegram_bot_config.required_channels`. Saving verifies the bot is an admin in each active channel. A saved list, including an empty one, overrides the optional `TELEGRAM_REQUIRED_CHANNELS` fallback. New shopping actions check membership; existing orders, wallet, and support stay available. This does not gate the website or Mini App.
   - **Free Drops:** **Admin → Free Drops** has background uploads, a Telegram post preview, formatted announcements and private download captions, and a custom claim label. Public photos and MP4 videos publish with the announcement as one native post or mixed album. Albums use an in-caption claim link. An optional claim window starts at publishing and posts a relative deadline. The bot handles `drop_<id>` deep links and checks the destination channel’s membership and the deadline on each claim, independently of the shop gate. Pausing preserves the public post. Deleting closes claims and removes all recorded Telegram message IDs before removing the Admin record. Older drops with incomplete IDs and posts outside Telegram’s deletion limits require manual channel removal. Run `pnpm db:push` for the claim-window and message-ID fields and keep `TELEGRAM_MEDIA_DIR` (default `data/channel-media/`) persistent and shared between Admin and the bot process.
   - **Transports & Cron:** Production webhook `POST /api/telegram/webhook` (verified via `TELEGRAM_WEBHOOK_SECRET`), scheduled catalog sync endpoint `GET/POST /api/cron/catalog-sync` and channel scheduler `GET/POST /api/cron/telegram-scheduler` (verified via `CRON_SECRET` or `TELEGRAM_WEBHOOK_SECRET`), Admin management `GET/POST /api/admin/telegram` and `/api/admin/telegram/channels`, and local polling + background catalog/channel ticks in `scripts/bot-polling.ts`.
   - **Website Links (`src/lib/public-links.ts`):** Footer, Checkout banners, USDT Guide, and Policies pages link to `@GrenShopSupport` and `@grenshopify_bot`.

### 3. Critical Engineering Invariants & Pitfalls
- **No external HTTP inside DB transactions:** Never call Canboso, NOWPayments, or Telegram inside `db.transaction(...)` with `FOR UPDATE` locks; run HTTP calls post-commit.
- **Canboso `slot` vs `slot_chatgpt_business`:** Only send `slot_months` for `product_id === "slot_chatgpt_business"`. Never send `slot_months` for catalog `slot` products.
- **Canboso credential persistence:** `GET /api/v2/telegram-buyer/orders` does NOT return credentials—always save `delivery.accounts` from the `POST /purchase` response immediately.
- **Secret redaction:** Never leak `CANBOSO_API_KEY` (`tgb_...`), `?key=`, or `TELEGRAM_BOT_TOKEN` in DB error columns, API responses, UI, or logs (`redactCanbosoSecrets`, `redactTelegramToken`).
- **Client/Server boundary:** Never import `@/db` or server-only modules (`@/lib/telegram/notify`, `@/lib/catalog-sync` DB functions, etc.) into `"use client"` components; use `src/lib/public-links.ts` or fetch `/api/...` routes.
- **Telegram Bot constraints:** All `callback_data` payloads MUST be `<= 64` UTF-8 bytes; omit `InlineKeyboardButton.url` for `localhost` / `127.0.0.1` URLs; `tgEditMessageText` treats `"message is not modified"` as ok; `sendPhoto` captions max `1024` chars.
- **Offline tests:** `scripts/test-core.ts` must stay 100% mocked/offline (`DISABLE_BACKGROUND_CATALOG_SYNC=1`, `TELEGRAM_BOT_TOKEN` cleared for sections 1–9, mocked `fetchImpl` in sections 9–11). Never call live Canboso `POST /purchase` in tests.

### 4. Key Commands
- `pnpm dev` — starts **both** Next.js dev server and Telegram bot poller (`scripts/dev.mjs`).
- `pnpm dev:web` — starts only Next.js dev server.
- `pnpm bot:dev` — starts only Telegram bot long-polling (`scripts/bot-polling.ts`).
- `pnpm db:push` — push Drizzle schema (`src/db/schema.ts`) to PostgreSQL.
- `pnpm test:core` — run full backend/integration verification suite (`scripts/test-core.ts`).
- `pnpm build` — production Next.js build + TypeScript check.

### 5. Next Milestones (Where We Stand)
1. **Impeccable Visual Polish Pass:** Review and refine web storefront + Mini App + Admin UI consistency (e.g., collapsible Admin config cards) if needed.
2. **Production Deployment & Go-Live Checklist:**
   - Top up Canboso USD wallet & sync/activate desired catalog items in Admin.
   - Configure Hetzner VPS behind Cloudflare HTTPS (`NEXT_PUBLIC_APP_URL=https://...`), switch `PAYMENT_PROVIDER=nowpayments` & `NEXT_PUBLIC_PAYMENT_PROVIDER=nowpayments`, register Telegram webhook + Mini App Menu Button from **Admin → Telegram Bot**, and enable automated PostgreSQL backups (`pg_dump`).
   - Optional: background cron/poller for open Canboso `waiting_seller` orders so buyers get instant Telegram DMs even before opening checkout.

> **Maintenance rule:** Whenever a major milestone is completed or architecture/env vars change, update this **Project Context** section in `AGENTS.md` (preserving the Next.js blocks at the top) and keep `README.md` in sync.
