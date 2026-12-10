---
name: GrenShop
description: Your Digital World, Simplified.
colors:
  violet-brand: "#8B5CF6"
  violet-cta: "#7C3AED"
  violet-cta-hover: "#6D28D9"
  mint-accent: "#2DD4BF"
  mint-bg: "#CCFBF1"
  mint-ink: "#0F766E"
  midnight: "#111827"
  midnight-surface: "#1F2937"
  ground-light: "#F9FAFB"
  surface-light: "#FFFFFF"
  surface-subtle: "#F3F4F6"
  ink-muted: "#4B5563"
  border-light: "#E5E7EB"
  border-dark: "#374151"
  danger: "#DC2626"
  danger-bg: "#FEE2E2"
typography:
  display:
    fontFamily: "Sora, system-ui, -apple-system, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Sora, system-ui, -apple-system, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Sora, system-ui, -apple-system, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Manrope, system-ui, -apple-system, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.55
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.45
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.violet-cta}"
    textColor: "{colors.surface-light}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.violet-cta-hover}"
  card-shelf:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.midnight}"
    rounded: "{rounded.lg}"
    padding: "20px"
  badge-instant:
    backgroundColor: "{colors.mint-bg}"
    textColor: "{colors.mint-ink}"
    rounded: "{rounded.sm}"
    padding: "4px 10px"
---

# Design System: GrenShop

## Overview

**Creative North Star: "Flagship Shelf & Live Counter"**

GrenShop is a light-first digital goods marketplace grounded in crisp retail clarity and anchored by a dark Midnight header and counter awning. Visitors land directly on live, filterable digital inventory with transparent USDT pricing, stock counts, and network rules rather than marketing hype or decorative chrome.

Both light and dark themes share the same spatial discipline: flat 1px borders without floating drop shadows, explicit status labels paired with icons, and tabular figures across all prices, timers, and order numbers.

**Key Characteristics:**
- Light-first retail ground (`ground-light`) paired with a Midnight (`midnight`) top counter and navigation bar.
- Brand Violet (`violet-brand`) reserved for the hexagonal G mark, wordmark accent, focus rings, and interactive hovers; deeper Violet (`violet-cta`) handles primary actions for WCAG AA button contrast.
- Mint (`mint-accent` / `mint-ink` on `mint-bg`) strictly reserved for verified payment, delivered code vaults, and instant-code availability badges.

## Colors

The palette pairs neutral retail surfaces with a single primary Violet action hue and a Mint confirmation hue.

### Primary
- **Electric Violet Brand** (`violet-brand`): Hexagonal G emblem, `Shop` wordmark accent, hover borders, and keyboard focus outlines.
- **Accessible Violet Action** (`violet-cta`, hover `violet-cta-hover`): Primary buy, checkout, and submit buttons with white text (exceeding 4.5:1 contrast).

### Secondary
- **Settlement Mint** (`mint-accent`, paired with `mint-ink` on `mint-bg` in light mode): Used strictly for instant-code badges, confirmed payment status, and revealed digital code vaults.

### Neutral
- **Midnight Ink & Header** (`midnight`, dark card surface `midnight-surface`): Header, counter awning, dark-mode background, and light-mode primary ink.
- **Storefront Ground & Cards** (`ground-light`, `surface-light`, `surface-subtle`): Light-mode page ground, product cards, and secondary chip backgrounds.
- **Slate Muted & Hairlines** (`ink-muted`, `border-light`, `border-dark`): Secondary metadata, table dividers, and card strokes.

### Named Rules
**The Mint Means Settled Rule.** Never use Mint (`mint-accent` or `mint-ink`) for generic marketing badges or decorative accents. Mint signals only instant-delivery readiness, confirmed settlement, or revealed digital codes.

**The AA Violet Split Rule.** Keep `violet-brand` for marks, focus rings, and dark-surface highlights, and use `violet-cta` for filled light-text buttons so interactive controls maintain >=4.5:1 contrast.

## Typography

**Display Font:** Sora (sans-serif fallback: system-ui, sans-serif)
**Body Font:** Manrope (sans-serif fallback: system-ui, sans-serif)
**Label/Mono Font:** JetBrains Mono (monospace fallback: ui-monospace, monospace)

**Character:** Geometric Sora headings establish clean retail authority, Manrope keeps product descriptions and policies legible at 65 to 70ch, and JetBrains Mono is restricted strictly to blockchain addresses, order numbers, network chips, and delivered digital codes.

### Hierarchy
- **Display** (`700`, `2.25rem` desktop / `1.5rem` mobile, `1.15` line-height, `-0.02em` tracking): Storefront awning H1.
- **Headline** (`700`, `1.5rem`, `1.25` line-height): Page headers and settlement rules heading.
- **Title** (`600`, `1.125rem`, `1.35` line-height): Product card titles and form section headings.
- **Body** (`400`, `0.9375rem`, `1.55` line-height): Product summaries, descriptions (capped around 68ch), and policy prose.
- **Mono** (`600`, `0.875rem`, `1.45` line-height, `tabular-nums`): Order codes (`GS-2026-XXXXXX`), wallet deposit addresses, QR invoice amounts, and delivered code vaults.

### Named Rules
**The Data-Only Mono Rule.** Monospace (`JetBrains Mono`) never serves as a decorative headline style; it appears solely on machine-readable identifiers, network badges, addresses, and digital codes.

## Layout

Content sits inside centered `max-w-7xl` containers (`px-4 sm:px-6 lg:px-8`) for the catalog shelf and narrower `max-w-4xl` to `max-w-6xl` containers for checkout, guides, and admin tables. Desktop product grids span 3 columns (`gap-5`), collapsing to 2 columns on tablet and 1 column on mobile, with horizontal-scroll filter rows on narrow viewports so the first product CTA remains visible above the fold.

## Elevation & Depth

Surfaces rely on flat 1px structural borders (`border-light` in light mode, `border-dark` in dark mode) and tonal surface contrast rather than ambient box shadows.

### Named Rules
**The Border-Not-Shadow Rule.** Cards and panels define their boundary once with a crisp 1px border (`1px solid`), shifting border color to `violet-brand` on interactive hover instead of stacking heavy drop shadows.

## Shapes

Consistent medium-rounded geometry balances approachable retail browsing with structured data: `12px` (`rounded-lg`) for product shelf cards and checkout containers, `8px` (`rounded-md`) for buttons, inputs, and network selector cards, and `6px` (`rounded-sm`) for inline status badges.

Icons use **Phosphor Icons** (`@phosphor-icons/react`): `duotone` weight for status badges and category tabs, and `bold` weight for small UI controls, with zero emoji icons.

## Components

### Buttons
- **Shape:** Gently rounded rectangles (`8px` radius), minimum `44px` height for comfortable touch targets.
- **Primary:** `violet-cta` fill, white semibold label, shifting to `violet-cta-hover` on hover and `2px` `violet-brand` outline on keyboard focus.
- **Secondary / Filter Tabs:** `1px` bordered neutral surface shifting to `midnight` (light mode) or `violet-cta` (dark mode) when active.

### Chips
- **Style:** `6px` rounded status chips pairing a 14px SVG icon with explicit text (`Instant code` in `mint-bg`/`mint-ink`, `Manual queue` in `surface-subtle`/`ink-muted`).

### Cards / Containers
- **Corner Style:** `12px` radius.
- **Background:** `surface-light` (`#FFFFFF`) in light mode, `midnight-surface` (`#1F2937`) in dark mode.
- **Border:** `1px` solid `border-light` / `border-dark`, transitioning to `violet-brand` on interactive cards.
- **Internal Padding:** `20px` on product cards, `24px` on checkout and form panels.

### Inputs / Fields
- **Style:** `8px` radius, `44px` minimum height, `1px` border over page ground (`ground-light` / `midnight`).
- **Focus:** `2px` solid `violet-brand` focus ring with `2px` offset.

### Navigation
- Sticky `64px` Midnight (`midnight`) top bar featuring the hexagonal `BrandLogo`, single-row primary links (`Catalog`, `USDT Guide`, `Orders`, conditional `Admin`), `EN` / `PT-BR` locale switch, theme toggle, and auth control, collapsing into an Escape-closable mobile drawer below `768px`.

## Do's and Don'ts

### Do:
- **Do** preserve `44px` minimum height on every button, tab, link action, and form input.
- **Do** use `tabular-nums` and `whitespace-nowrap` on USDT prices and countdown timers.
- **Do** verify both light and dark modes meet WCAG 2.1 AA contrast (`4.5:1` normal text).

### Don't:
- **Don't** place eyebrows or kickers above headings.
- **Don't** use em dashes (`—`), emoji icons, or left-edge colored accent stripes.
- **Don't** display fabricated statistics, fake customer testimonials, or unverified trust badges.
