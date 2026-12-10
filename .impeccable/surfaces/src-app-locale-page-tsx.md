---
version: 1
slug: "src-app-locale-page-tsx"
primary_target: "src/app/[locale]/page.tsx"
related_targets: ["src/app/[locale]/products/[slug]/page.tsx","src/app/[locale]/checkout/[orderId]/page.tsx","src/app/[locale]/orders/page.tsx","src/app/[locale]/admin/page.tsx"]
---

# Surface Brief: GrenShop Storefront & Core Flows

## Scope & Modes
- `src/app/[locale]/page.tsx` — `persuade` (Flagship Shelf & Live Counter storefront)
- `src/app/[locale]/products/[slug]/page.tsx` — `persuade` (Product detail + network/email checkout initiation)
- `src/app/[locale]/checkout/[orderId]/page.tsx` — `operate` (Live USDT payment & code delivery screen)
- `src/app/[locale]/orders/page.tsx` — `operate` (Customer order history & guest lookup)
- `src/app/[locale]/admin/page.tsx` — `operate` (Admin fulfillment queue & code inventory)

## Audience & Task
International developers, freelancers, and digital buyers (EN primary, pt-BR secondary) buying legitimate gift cards, software licenses, and top-up vouchers with USDT. Visitors need visible pricing, delivery mode (instant code vs. manual queue), live stock count, and supported networks before signup, followed by exact-amount USDT payment with QR code and instant or tracked code delivery.

## Direction contract
- THESIS: A working retail shelf and live settlement counter directly in the first viewport, refusing generic SaaS hero marketing pages with decorative stats, fake testimonials, and buried catalogs.
- OWN-WORLD: Light-first `#F9FAFB` ground with crisp `#FFFFFF` shelf cards and `#E5E7EB` 1px borders, anchored by a Midnight `#111827` brand header and compact counter awning, Violet `#8B5CF6` primary buy actions, Mint `#2DD4BF` (dark-mint `#0F766E` text on light surfaces) reserved strictly for verified payment and instant-delivery states, and Sora + Manrope + tabular JetBrains Mono typography.
- STORY: Visitors see verified stock, exact USDT pricing, and supported networks (TRC20, ERC20, Polygon) immediately, filter to the product they need, initiate checkout with email and network choice, settle via QR/address, and receive their digital code or tracked manual status.
- FIRST VIEWPORT: Compact Midnight `#111827` header + counter awning with the hexagonal G BrandLogo, H1 ("Your Digital World, Simplified."), one-sentence value proposition, and supported USDT network pills, flowing directly into the live search/category/delivery filter bar and multi-column product shelf with real stock counts and Violet "Buy with USDT" CTAs.
- FORM: Grounded candidate 6 (Flagship Shelf & Live Counter), `seed:793103c83c3b0a49` (code-led).
- FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
