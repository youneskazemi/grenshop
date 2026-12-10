# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Next.js (App Router, TypeScript), PostgreSQL, Drizzle ORM, Better Auth (Google OAuth + Telegram Login Widget with account linking, no password registration or SMTP needed), Tailwind CSS + shadcn/ui, next-intl (EN primary, pt-BR secondary), NOWPayments crypto checkout adapter with local sandbox/mock mode. Deployment target: Docker on a self-hosted Hetzner VPS behind Cloudflare.

## Users
International developers, freelancers, and digital buyers who want to pay with USDT for legitimate digital goods (gift cards, software licenses, and top-up vouchers). English-speaking global users first, with Brazilian Portuguese (`pt-BR`) as the first localized market.

## Product Purpose
GrenShop is an international digital products marketplace accepting USDT payments with reliable, automated delivery. Success means visitors immediately understand what they are buying, which blockchain network and exact amount to send, and receive verified digital codes or clear fulfillment status without confusion or duplicate charges.

## Positioning
A clean, transparent international digital storefront built around USDT checkout: visible pricing before signup, explicit network selection and live payment status, instant delivery from verified code inventory (plus a tracked manual fulfillment queue where needed), and zero affiliation claims with third-party brands.

## Operating Context
- Web storefront (SSR/SEO-friendly product, category, and payment-guide pages), customer order dashboard, and admin fulfillment/inventory panel.
- Asynchronous payment and fulfillment flow: order validation on the server, verified payment webhooks with signature checks and idempotency, transactional code-pool allocation or manual fulfillment queue, and full audit trail.
- Multi-locale URL structure (`/en/...`, `/pt-br/...`) with `hreflang` and self-referencing canonicals; no forced IP redirects.

## Capabilities and Constraints
- **Catalog & fulfillment:** Authorized digital gift cards, software licenses, and top-up vouchers delivered via instant Postgres code-pool inventory or an admin manual fulfillment queue. Provider-agnostic fulfillment interface so authorized distributor APIs (e.g., Reloadly) can plug in later.
- **Payments:** USDT via NOWPayments plus a local sandbox/mock provider for development and testing. Must handle pending, confirmed, underpaid, overpaid, expired, and failed states safely without double fulfillment.
- **Auth & hosting:** Passwordless verified identity via Google OAuth and Telegram Login Widget (supporting two-way account linking in Better Auth + PostgreSQL), eliminating public password-spam registrations and SMTP email verification hosting. Admin access is assigned via `ADMIN_EMAILS` / `ADMIN_TELEGRAM_IDS`.
- **Open decisions (undecided):** Final domain registration and trademark clearance (`grenshop.com`), specific authorized upstream gift-card/license distributors and commercial margins, exact supported USDT networks at launch (e.g., TRC20/ERC20/Polygon), and live support channel.

## Brand Commitments
- **Name:** GrenShop
- **Tagline:** "Your Digital World, Simplified."
- **Visual asset on hand:** `assets/GrenShop Tech Brand Presentation Board.png` (binding reference: geometric hexagonal G mark, GrenShop wordmark with `Shop` accented in Violet, Midnight `#111827`, Violet `#8B5CF6`, Mint `#2DD4BF`, Slate `#6B7280`, Background `#F9FAFB`).
- **Voice:** Direct, transparent, trustworthy digital marketplace (not a hype crypto exchange). Never imply official affiliation with third-party brands.

## Evidence on Hand
- Brand presentation board: `assets/GrenShop Tech Brand Presentation Board.png`.
- **Absences (must not be fabricated):** No real customer testimonials, no live user/order statistics, no partner/client logo bar, and no third-party security/compliance certifications yet.

## Product Principles
1. **Clarity before checkout:** Show exact product format, delivery method (instant code vs. manual queue), pricing, and supported USDT networks before asking users to register or pay.
2. **Idempotent money and fulfillment:** Never trust client-side payment state; verify webhooks server-side and guarantee an order is never fulfilled twice.
3. **Truthful social proof:** Ship real product capability, transparent refund/delivery policies, and real order states instead of invented numbers or testimonials.
4. **International by structure, focused at launch:** Support clean locale routing (`en`, `pt-BR`) from day one without bloating into untranslated thin pages.

## Accessibility & Inclusion
WCAG 2.1 AA minimum: 4.5:1 normal text contrast (3:1 large text) in both light and dark modes, full keyboard navigation with visible focus indicators, 44px minimum touch targets on mobile, and explicit text/icon status labels so payment states never rely on color alone.
