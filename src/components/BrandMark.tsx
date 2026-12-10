import type { ReactNode } from "react";
import {
  siAdguard,
  siApple,
  siAutodesk,
  siDigitalocean,
  siExpressvpn,
  siGmail,
  siJetbrains,
  siKaspersky,
  siMullvad,
  siNetflix,
  siNordvpn,
  siNorton,
  siPlaystation,
  siPrivateinternetaccess,
  siProtonvpn,
  siSpotify,
  siSteam,
  siSurfshark,
  siYoutube,
  siZoom,
  type SimpleIcon,
} from "simple-icons";
import type { BrandId } from "@/lib/product-catalog-meta";

type BrandMarkSize = "xs" | "sm" | "md" | "lg";

const SIZE_CONTAINER: Record<BrandMarkSize, string> = {
  xs: "size-5 rounded",
  sm: "size-7 rounded-md",
  md: "size-11 rounded-lg",
  lg: "size-13 rounded-xl",
};

const SIZE_SVG: Record<BrandMarkSize, string> = {
  xs: "size-3",
  sm: "size-4",
  md: "size-6",
  lg: "size-7",
};

/** Tier 1: Official static SVGs copied from @lobehub/icons-static-svg into public/brands/ */
const PUBLIC_BRAND_SVGS: ReadonlySet<BrandId> = new Set<BrandId>([
  "adobe",
  "capcut",
  "chatgpt",
  "claude",
  "copilot",
  "cursor",
  "elevenlabs",
  "figma",
  "gemini",
  "grok",
  "kling",
  "microsoft_365",
  "minimax",
  "notion",
]);

/** Tier 2: Verified named exports from simple-icons with high-contrast background hexes */
const SIMPLE_ICON_BRANDS: Partial<
  Record<BrandId, { icon: SimpleIcon; bg: string }>
> = {
  netflix: { icon: siNetflix, bg: "#D81F26" },
  spotify: { icon: siSpotify, bg: "#15803D" },
  youtube: { icon: siYoutube, bg: "#DC2626" },
  nordvpn: { icon: siNordvpn, bg: "#2563EB" },
  expressvpn: { icon: siExpressvpn, bg: "#C81E1E" },
  surfshark: { icon: siSurfshark, bg: "#0D9488" },
  proton: { icon: siProtonvpn, bg: "#5B21B6" },
  kaspersky: { icon: siKaspersky, bg: "#006D5C" },
  adguard: { icon: siAdguard, bg: "#15803D" },
  norton: { icon: siNorton, bg: "#18181B" },
  pia: { icon: siPrivateinternetaccess, bg: "#1E811F" },
  mullvad: { icon: siMullvad, bg: "#294D73" },
  autodesk: { icon: siAutodesk, bg: "#0F766E" },
  zoom: { icon: siZoom, bg: "#0B5CFF" },
  jetbrains: { icon: siJetbrains, bg: "#111827" },
  gmail: { icon: siGmail, bg: "#D93025" },
  digitalocean: { icon: siDigitalocean, bg: "#0069FF" },
  steam: { icon: siSteam, bg: "#1E293B" },
  apple: { icon: siApple, bg: "#18181B" },
  playstation: { icon: siPlaystation, bg: "#0070D1" },
};

function MonoSvg({
  text,
  sizeClass,
  small,
}: {
  text: string;
  sizeClass: string;
  small?: boolean;
}) {
  return (
    <svg viewBox="0 0 24 24" className={sizeClass} aria-hidden="true">
      <text
        x="12"
        y="12.5"
        textAnchor="middle"
        dominantBaseline="central"
        fill="currentColor"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontWeight="800"
        fontSize={
          small
            ? "9.5"
            : text.length > 2
              ? "8.5"
              : text.length === 2
                ? "11"
                : "13.5"
        }
        letterSpacing="-0.4"
      >
        {text}
      </text>
    </svg>
  );
}

interface CustomBrandStyle {
  bg: string;
  glyph: (sizeClass: string) => ReactNode;
}

/** Tier 3: Clean geometric vector marks for niche/regional brands not in Tier 1 or Tier 2 */
const CUSTOM_BRAND_STYLES: Partial<Record<BrandId, CustomBrandStyle>> = {
  heygen: {
    bg: "#6D28D9",
    glyph: (s) => (
      <svg viewBox="0 0 24 24" fill="none" className={s} aria-hidden="true">
        <rect
          x="4"
          y="6"
          width="11"
          height="12"
          rx="2.5"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path d="M15 10.5l5-3v9l-5-3v-3Z" fill="currentColor" />
      </svg>
    ),
  },
  muse_ai: {
    bg: "#7C3AED",
    glyph: (s) => (
      <svg viewBox="0 0 24 24" fill="none" className={s} aria-hidden="true">
        <path d="M9 7.5l8 4.5-8 4.5V7.5Z" fill="currentColor" />
        <rect
          x="4"
          y="5"
          width="16"
          height="14"
          rx="3"
          stroke="currentColor"
          strokeWidth="1.9"
        />
      </svg>
    ),
  },
  higgsfield: {
    bg: "#312E81",
    glyph: (s) => <MonoSvg text="HF" sizeClass={s} />,
  },
  canva: {
    bg: "#0E7490",
    glyph: (s) => <MonoSvg text="C" sizeClass={s} />,
  },
  meitu: {
    bg: "#DB2777",
    glyph: (s) => <MonoSvg text="MT" sizeClass={s} />,
  },
  xingtu: {
    bg: "#0F172A",
    glyph: (s) => <MonoSvg text="XT" sizeClass={s} />,
  },
  wink: {
    bg: "#7E22CE",
    glyph: (s) => <MonoSvg text="WK" sizeClass={s} />,
  },
  youku: {
    bg: "#1D4ED8",
    glyph: (s) => <MonoSvg text="YK" sizeClass={s} />,
  },
  galaxy_play: {
    bg: "#1E3A8A",
    glyph: (s) => <MonoSvg text="GP" sizeClass={s} />,
  },
  vieon: {
    bg: "#047857",
    glyph: (s) => <MonoSvg text="VN" sizeClass={s} />,
  },
  tv360: {
    bg: "#DC2626",
    glyph: (s) => <MonoSvg text="360" sizeClass={s} small />,
  },
  hma: {
    bg: "#D97706",
    glyph: (s) => <MonoSvg text="HMA" sizeClass={s} small />,
  },
  purevpn: {
    bg: "#0F766E",
    glyph: (s) => <MonoSvg text="PV" sizeClass={s} />,
  },
  hotspot_shield: {
    bg: "#1D4ED8",
    glyph: (s) => <MonoSvg text="HS" sizeClass={s} />,
  },
  ipvanish: {
    bg: "#047857",
    glyph: (s) => <MonoSvg text="IP" sizeClass={s} />,
  },
  windows: {
    bg: "#0284C7",
    glyph: (s) => (
      <svg viewBox="0 0 24 24" fill="currentColor" className={s} aria-hidden="true">
        <rect x="4.5" y="4.5" width="6.5" height="6.5" rx="0.8" />
        <rect x="13" y="4.5" width="6.5" height="6.5" rx="0.8" />
        <rect x="4.5" y="13" width="6.5" height="6.5" rx="0.8" />
        <rect x="13" y="13" width="6.5" height="6.5" rx="0.8" />
      </svg>
    ),
  },
  gpm: {
    bg: "#334155",
    glyph: (s) => <MonoSvg text="GPM" sizeClass={s} small />,
  },
  icloud: {
    bg: "#0284C7",
    glyph: (s) => (
      <svg viewBox="0 0 24 24" fill="none" className={s} aria-hidden="true">
        <path
          d="M7.5 17.5h9.5a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.6-1.3A3.8 3.8 0 0 0 7.5 17.5Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  nintendo: {
    bg: "#DC2626",
    glyph: (s) => <MonoSvg text="NS" sizeClass={s} />,
  },
  generic_gift: {
    bg: "#7C3AED",
    glyph: (s) => (
      <svg viewBox="0 0 24 24" fill="none" className={s} aria-hidden="true">
        <rect
          x="4"
          y="9"
          width="16"
          height="11"
          rx="2"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path d="M12 9v11M4 13h16" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M12 9c-1.5-3-5-3-5-.5S10 9 12 9Zm0 0c1.5-3 5-3 5-.5S14 9 12 9Z"
          stroke="currentColor"
          strokeWidth="1.8"
        />
      </svg>
    ),
  },
  generic_voucher: {
    bg: "#4F46E5",
    glyph: (s) => (
      <svg viewBox="0 0 24 24" fill="none" className={s} aria-hidden="true">
        <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="2" />
        <path
          d="M12 8v8M9.5 10.2c0-1 1.1-1.7 2.5-1.7s2.5.7 2.5 1.7-1.1 1.6-2.5 1.8c-1.4.2-2.5.8-2.5 1.8s1.1 1.7 2.5 1.7 2.5-.7 2.5-1.7"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  generic_software: {
    bg: "#334155",
    glyph: (s) => (
      <svg viewBox="0 0 24 24" fill="none" className={s} aria-hidden="true">
        <circle cx="8.5" cy="14" r="3.5" stroke="currentColor" strokeWidth="2" />
        <path
          d="M11.2 11.8L18.5 5.5M16 7.5l2 2"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
};

const TIER1_BRAND_COLORS: Partial<Record<BrandId, string>> = {
  claude: "#D97757",
  chatgpt: "#10A37F",
  gemini: "#4F46E5",
  grok: "#18181B",
  cursor: "#1E293B",
  copilot: "#0284C7",
  elevenlabs: "#111827",
  minimax: "#BE185D",
  kling: "#0F766E",
  adobe: "#DC2626",
  figma: "#7C3AED",
  capcut: "#111827",
  microsoft_365: "#EA580C",
  notion: "#1F2937",
};

export function getBrandColor(brandId: BrandId): string {
  return (
    TIER1_BRAND_COLORS[brandId] ??
    SIMPLE_ICON_BRANDS[brandId]?.bg ??
    CUSTOM_BRAND_STYLES[brandId]?.bg ??
    "#334155"
  );
}

export function BrandMark({
  brandId,
  size = "md",
  className = "",
}: {
  brandId: BrandId;
  size?: BrandMarkSize;
  className?: string;
}) {
  if (PUBLIC_BRAND_SVGS.has(brandId)) {
    return (
      <span
        className={`grid shrink-0 place-items-center bg-white border border-[var(--border)] select-none ${SIZE_CONTAINER[size]} ${className}`}
        aria-hidden="true"
      >
        <img
          src={`/brands/${brandId}.svg`}
          alt=""
          className={`${SIZE_SVG[size]} object-contain`}
        />
      </span>
    );
  }

  const siEntry = SIMPLE_ICON_BRANDS[brandId];
  if (siEntry) {
    return (
      <span
        className={`grid shrink-0 place-items-center border border-black/10 dark:border-white/15 select-none ${SIZE_CONTAINER[size]} ${className}`}
        style={{ backgroundColor: siEntry.bg, color: "#FFFFFF" }}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={SIZE_SVG[size]}
          aria-hidden="true"
        >
          <path d={siEntry.icon.path} />
        </svg>
      </span>
    );
  }

  const custom =
    CUSTOM_BRAND_STYLES[brandId] ?? CUSTOM_BRAND_STYLES.generic_software!;
  return (
    <span
      className={`grid shrink-0 place-items-center border border-black/10 dark:border-white/15 select-none ${SIZE_CONTAINER[size]} ${className}`}
      style={{ backgroundColor: custom.bg, color: "#FFFFFF" }}
      aria-hidden="true"
    >
      {custom.glyph(SIZE_SVG[size])}
    </span>
  );
}
