export type StorefrontCollectionId =
  | "ai_tools"
  | "ai_media"
  | "design_editing"
  | "vpn_security"
  | "streaming"
  | "software_office"
  | "cloud_accounts"
  | "gift_cards";

export type BrandId =
  | "claude"
  | "chatgpt"
  | "gemini"
  | "grok"
  | "cursor"
  | "copilot"
  | "elevenlabs"
  | "minimax"
  | "heygen"
  | "kling"
  | "muse_ai"
  | "higgsfield"
  | "canva"
  | "adobe"
  | "figma"
  | "capcut"
  | "meitu"
  | "xingtu"
  | "wink"
  | "netflix"
  | "spotify"
  | "youtube"
  | "youku"
  | "galaxy_play"
  | "vieon"
  | "tv360"
  | "nordvpn"
  | "expressvpn"
  | "surfshark"
  | "proton"
  | "kaspersky"
  | "hma"
  | "adguard"
  | "norton"
  | "pia"
  | "purevpn"
  | "hotspot_shield"
  | "ipvanish"
  | "mullvad"
  | "microsoft_365"
  | "windows"
  | "autodesk"
  | "zoom"
  | "gpm"
  | "jetbrains"
  | "notion"
  | "icloud"
  | "gmail"
  | "digitalocean"
  | "steam"
  | "apple"
  | "playstation"
  | "nintendo"
  | "generic_gift"
  | "generic_voucher"
  | "generic_software";

export type WarrantyTier = "full" | "limited" | "none" | "unspecified";

export type PriceBucketId =
  | "all"
  | "under_2"
  | "2_to_5"
  | "5_to_15"
  | "15_plus";

export type AccessType =
  | "api_credits"
  | "redeem_key"
  | "invite_slot"
  | "account";

export interface ProductMeta {
  cleanTitle: string;
  brandId: BrandId;
  brandLabel: string;
  collection: StorefrontCollectionId;
  duration: string | null;
  quota: string | null;
  devices: string | null;
  accessType: AccessType;
  warrantyTier: WarrantyTier;
  warrantyLabelEn: string | null;
  warrantyLabelPt: string | null;
}

export interface ParsedDescription {
  deliveryFormat: string | null;
  apiBaseUrl: string | null;
  apiModels: string[];
  vpnRequired: boolean;
  warnings: string[];
  cleanedBody: string;
}

export const COLLECTION_ORDER: StorefrontCollectionId[] = [
  "ai_tools",
  "ai_media",
  "design_editing",
  "vpn_security",
  "streaming",
  "software_office",
  "cloud_accounts",
  "gift_cards",
];

const EMOJI_PATTERN =
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0E\uFE0F\u200D]/gu;

export function cleanProductTitle(raw: string): string {
  const cleaned = raw
    .replace(EMOJI_PATTERN, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—·]+|[\s\-–—·]+$/g, "")
    .trim();
  return cleaned || raw.trim();
}

export function extractDuration(
  title: string,
  denomination?: string
): string | null {
  const withoutWarranty = title
    .replace(
      /\b(?:no|full(?:time)?|\d+\s*-?\s*(?:h|hr|hours?|d|days?|y|years?))\s*(?:login\s+)?warranty\b/gi,
      " "
    )
    .replace(
      /\bwarranty\s*\d+\s*-?\s*(?:h|hr|hours?|d|days?|y|years?)\b/gi,
      " "
    )
    .replace(/\(\s*\)/g, " ");

  if (/\bpermanent\b/i.test(withoutWarranty)) {
    return "Permanent";
  }

  const yearMatch = withoutWarranty.match(/\b(\d+)\s*(?:years?|yr|y)\b/i);
  if (yearMatch) {
    const n = yearMatch[1];
    return n === "1" ? "1 Year" : `${n} Years`;
  }

  const monthMatch = withoutWarranty.match(
    /\b(\d+(?:\s*-\s*\d+)?)\s*(?:months?|mth|mo)\b/i
  );
  if (monthMatch) {
    const range = monthMatch[1].replace(/\s+/g, "");
    return range === "1" ? "1 Month" : `${range} Months`;
  }

  const dayMatch = withoutWarranty.match(
    /\b(\d+(?:\s*-\s*\d+)?)\s*(?:days?|d)\b/i
  );
  if (dayMatch) {
    const range = dayMatch[1].replace(/\s+/g, "");
    return range === "1" ? "1 Day" : `${range} Days`;
  }

  if (/\b24h\b/i.test(withoutWarranty)) {
    return "24 Hours";
  }

  const fallback = denomination?.trim();
  if (fallback && fallback !== "Standard") {
    return fallback;
  }

  return null;
}

export function extractWarranty(title: string): {
  tier: WarrantyTier;
  labelEn: string | null;
  labelPt: string | null;
} {
  if (/\bno\s+warranty\b/i.test(title)) {
    return {
      tier: "none",
      labelEn: "No warranty",
      labelPt: "Sem garantia",
    };
  }

  if (/\bfull(?:time)?\s+warranty\b/i.test(title)) {
    return {
      tier: "full",
      labelEn: "Full warranty",
      labelPt: "Garantia total",
    };
  }

  const hourMatch =
    title.match(/(\d+)\s*(?:h|hr|hours?)\s*(?:login\s+)?warranty/i) ??
    title.match(/warranty\s*(\d+)\s*(?:h|hr|hours?)/i);
  if (hourMatch) {
    const n = hourMatch[1];
    return {
      tier: "limited",
      labelEn: `${n}h warranty`,
      labelPt: `Garantia ${n}h`,
    };
  }

  const dayMatch =
    title.match(/(\d+)\s*-?\s*(?:d|days?)\s*warranty/i) ??
    title.match(/warranty\s*(\d+)\s*-?\s*(?:d|days?)/i);
  if (dayMatch) {
    const n = dayMatch[1];
    return {
      tier: "limited",
      labelEn: `${n}d warranty`,
      labelPt: `Garantia ${n}d`,
    };
  }

  const yearMatch =
    title.match(/(\d+)\s*-?\s*(?:y|years?)\s*warranty/i) ??
    title.match(/warranty\s*(\d+)\s*-?\s*(?:y|years?)/i);
  if (yearMatch) {
    const n = yearMatch[1];
    return {
      tier: "limited",
      labelEn: `${n}y warranty`,
      labelPt: `Garantia ${n}a`,
    };
  }

  return {
    tier: "unspecified",
    labelEn: null,
    labelPt: null,
  };
}

interface BrandRule {
  pattern: RegExp;
  brandId: BrandId;
  brandLabel: string;
  collection: StorefrontCollectionId;
}

const BRAND_RULES: BrandRule[] = [
  // AI & API Credits
  { pattern: /claude/i, brandId: "claude", brandLabel: "Claude API", collection: "ai_tools" },
  { pattern: /chat\s*gpt|codex/i, brandId: "chatgpt", brandLabel: "ChatGPT / OpenAI", collection: "ai_tools" },
  { pattern: /gemini|veo\s*3/i, brandId: "gemini", brandLabel: "Gemini / Google AI", collection: "ai_tools" },
  { pattern: /grok/i, brandId: "grok", brandLabel: "Grok (xAI)", collection: "ai_tools" },
  { pattern: /cursor/i, brandId: "cursor", brandLabel: "Cursor", collection: "ai_tools" },
  { pattern: /copilot/i, brandId: "copilot", brandLabel: "Microsoft Copilot", collection: "ai_tools" },

  // AI Video & Voice
  { pattern: /elevenlabs/i, brandId: "elevenlabs", brandLabel: "ElevenLabs", collection: "ai_media" },
  { pattern: /minimax/i, brandId: "minimax", brandLabel: "Minimax", collection: "ai_media" },
  { pattern: /heygen/i, brandId: "heygen", brandLabel: "HeyGen", collection: "ai_media" },
  { pattern: /kling|king\s*stand/i, brandId: "kling", brandLabel: "Kling AI", collection: "ai_media" },
  { pattern: /higgsfield/i, brandId: "higgsfield", brandLabel: "Higgsfield", collection: "ai_media" },

  // Design & Editing
  { pattern: /canva/i, brandId: "canva", brandLabel: "Canva", collection: "design_editing" },
  { pattern: /adobe/i, brandId: "adobe", brandLabel: "Adobe", collection: "design_editing" },
  { pattern: /figma/i, brandId: "figma", brandLabel: "Figma", collection: "design_editing" },
  { pattern: /capcut/i, brandId: "capcut", brandLabel: "CapCut", collection: "design_editing" },
  { pattern: /meitu/i, brandId: "meitu", brandLabel: "Meitu", collection: "design_editing" },
  { pattern: /xingtu/i, brandId: "xingtu", brandLabel: "Xingtu", collection: "design_editing" },
  { pattern: /\bwink\b/i, brandId: "wink", brandLabel: "Wink", collection: "design_editing" },

  // Streaming & Music
  { pattern: /netflix/i, brandId: "netflix", brandLabel: "Netflix", collection: "streaming" },
  { pattern: /spotify/i, brandId: "spotify", brandLabel: "Spotify", collection: "streaming" },
  { pattern: /youtube/i, brandId: "youtube", brandLabel: "YouTube", collection: "streaming" },
  { pattern: /youku/i, brandId: "youku", brandLabel: "Youku", collection: "streaming" },
  { pattern: /galaxy\s*play/i, brandId: "galaxy_play", brandLabel: "Galaxy Play", collection: "streaming" },
  { pattern: /vieon/i, brandId: "vieon", brandLabel: "VieON", collection: "streaming" },
  { pattern: /tv360/i, brandId: "tv360", brandLabel: "TV360", collection: "streaming" },

  // VPN & Security
  { pattern: /nord\s*vpn/i, brandId: "nordvpn", brandLabel: "NordVPN", collection: "vpn_security" },
  { pattern: /express\s*vpn/i, brandId: "expressvpn", brandLabel: "ExpressVPN", collection: "vpn_security" },
  { pattern: /surfshark/i, brandId: "surfshark", brandLabel: "Surfshark", collection: "vpn_security" },
  { pattern: /proton/i, brandId: "proton", brandLabel: "Proton", collection: "vpn_security" },
  { pattern: /kaspersky/i, brandId: "kaspersky", brandLabel: "Kaspersky", collection: "vpn_security" },
  { pattern: /hma\s*vpn/i, brandId: "hma", brandLabel: "HMA VPN", collection: "vpn_security" },
  { pattern: /adguard/i, brandId: "adguard", brandLabel: "AdGuard VPN", collection: "vpn_security" },
  { pattern: /norton/i, brandId: "norton", brandLabel: "Norton VPN", collection: "vpn_security" },
  { pattern: /pia\s*vpn/i, brandId: "pia", brandLabel: "PIA VPN", collection: "vpn_security" },
  { pattern: /purevpn/i, brandId: "purevpn", brandLabel: "PureVPN", collection: "vpn_security" },
  { pattern: /hotspot\s*shield/i, brandId: "hotspot_shield", brandLabel: "Hotspot Shield", collection: "vpn_security" },
  { pattern: /ipvanish/i, brandId: "ipvanish", brandLabel: "IPVanish", collection: "vpn_security" },
  { pattern: /mullvad/i, brandId: "mullvad", brandLabel: "Mullvad VPN", collection: "vpn_security" },

  // Software & Office
  { pattern: /microsoft\s*365|office\s*(?:365|2016|2019|2021|2024)/i, brandId: "microsoft_365", brandLabel: "Microsoft 365", collection: "software_office" },
  { pattern: /windows/i, brandId: "windows", brandLabel: "Windows", collection: "software_office" },
  { pattern: /autodesk|autocad/i, brandId: "autodesk", brandLabel: "Autodesk", collection: "software_office" },
  { pattern: /\bzoom\b/i, brandId: "zoom", brandLabel: "Zoom", collection: "software_office" },
  { pattern: /\bgpm\b/i, brandId: "gpm", brandLabel: "GPM Login", collection: "software_office" },
  { pattern: /jetbrains/i, brandId: "jetbrains", brandLabel: "JetBrains", collection: "software_office" },
  { pattern: /notion/i, brandId: "notion", brandLabel: "Notion", collection: "software_office" },

  // Cloud & Accounts
  { pattern: /icloud/i, brandId: "icloud", brandLabel: "iCloud", collection: "cloud_accounts" },
  { pattern: /digitalocean/i, brandId: "digitalocean", brandLabel: "DigitalOcean", collection: "cloud_accounts" },

  // Gift Cards & Vouchers
  { pattern: /steam/i, brandId: "steam", brandLabel: "Steam", collection: "gift_cards" },
  { pattern: /apple\s*app\s*store|itunes/i, brandId: "apple", brandLabel: "Apple Store", collection: "gift_cards" },
  { pattern: /playstation|\bpsn\b/i, brandId: "playstation", brandLabel: "PlayStation", collection: "gift_cards" },
  { pattern: /nintendo/i, brandId: "nintendo", brandLabel: "Nintendo", collection: "gift_cards" },

  // Muse AI / AI Video Keys (placed after brand-specific VIP rules)
  { pattern: /\bmuse\b|vip\s+ultra|create\s+2k\s+images/i, brandId: "muse_ai", brandLabel: "Muse AI", collection: "ai_media" },
];

export function classifyProduct(product: {
  titleEn: string;
  category: string;
  denomination?: string;
}): ProductMeta {
  const cleanTitle = cleanProductTitle(product.titleEn);
  const duration = extractDuration(cleanTitle, product.denomination);
  const quota = extractQuota(cleanTitle);
  const devices = extractDevices(cleanTitle);
  const accessType = extractAccessType(cleanTitle, product.category);
  const warranty = extractWarranty(cleanTitle);

  let brandId: BrandId;
  let brandLabel: string;
  let collection: StorefrontCollectionId;

  // Gmail-primary FIRST so trial descriptions ("GMAIL READY TRIAL GPT, YTB PRE, CAPCUT") stay in Gmail
  if (
    /(?:^|\b)(?:vietnamese\s+|old\s+random\s+)?gmail\b/i.test(cleanTitle) &&
    !/gemini/i.test(cleanTitle) &&
    !/rent\s+mail/i.test(cleanTitle)
  ) {
    brandId = "gmail";
    brandLabel = "Gmail";
    collection = "cloud_accounts";
  } else {
    const matched = BRAND_RULES.find((rule) => rule.pattern.test(cleanTitle));
    if (matched) {
      brandId = matched.brandId;
      brandLabel = matched.brandLabel;
      collection = matched.collection;
    } else if (product.category === "gift_cards") {
      brandId = "generic_gift";
      brandLabel = "Gift Card";
      collection = "gift_cards";
    } else if (product.category === "topup_vouchers") {
      brandId = "generic_voucher";
      brandLabel = "Voucher";
      collection = "gift_cards";
    } else {
      brandId = "generic_software";
      brandLabel = "Software";
      collection = "software_office";
    }
  }

  return {
    cleanTitle,
    brandId,
    brandLabel,
    collection,
    duration,
    quota,
    devices,
    accessType,
    warrantyTier: warranty.tier,
    warrantyLabelEn: warranty.labelEn,
    warrantyLabelPt: warranty.labelPt,
  };
}

export function extractQuota(title: string): string | null {
  const scaledMatch = title.match(
    /\b(\d+(?:[.,]\d+)?)\s*([kmb])\s*(credit|credits|token|tokens)\b/i
  );
  if (scaledMatch) {
    const unit = scaledMatch[3].toLowerCase().startsWith("token")
      ? "tokens"
      : "credits";
    return `${scaledMatch[1]}${scaledMatch[2].toUpperCase()} ${unit}`;
  }

  const perDayMatch = title.match(/\b(\d+(?:,\d+)?)\s*credits?\/day\b/i);
  if (perDayMatch) {
    return `${perDayMatch[1]} credits/day`;
  }

  const plainCreditMatch = title.match(/\b(\d+(?:,\d+)?)\s*(?:credits?|cre)\b/i);
  if (plainCreditMatch) {
    return `${plainCreditMatch[1]} credits`;
  }

  const storageMatch = title.match(/\b(\d+(?:\.\d+)?)\s*(tb|gb)\b/i);
  if (storageMatch) {
    return `${storageMatch[1]}${storageMatch[2].toUpperCase()}`;
  }

  return null;
}

export function extractDevices(title: string): string | null {
  const m = title.match(/\b(\d+)\s*devices?\b/i);
  if (!m) return null;
  return Number(m[1]) === 1 ? "1 device" : `${m[1]} devices`;
}

export function extractAccessType(title: string, category: string): AccessType {
  if (category === "gift_cards" || category === "topup_vouchers") {
    return "redeem_key";
  }
  if (/\b(?:key|cdk|redeem|voucher|gift\s*card|license)\b/i.test(title)) {
    return "redeem_key";
  }
  if (/\bapi\b/i.test(title) || /\b\d+[kmb]\s*(?:credit|token)/i.test(title)) {
    return "api_credits";
  }
  if (/\bslot\b|\badd\s+family\b|\blink\b/i.test(title)) {
    return "invite_slot";
  }
  return "account";
}

export function parseProductDescription(
  raw: string,
  isVpnProduct = false
): ParsedDescription {
  const normalized = raw.replace(/\r\n/g, "\n").trim();

  const formatMatch = normalized.match(/format\s*:\s*([^\n]+)/i);
  const deliveryFormat = formatMatch
    ? cleanProductTitle(formatMatch[1])
    : null;

  const baseUrlMatch = normalized.match(/base\s*url\s*:\s*(https:\/\/[^\s]+)/i);
  const apiBaseUrl = baseUrlMatch ? baseUrlMatch[1].trim() : null;

  const modelsMatch = normalized.match(/models?\s*:\s*([^\n]+)/i);
  const apiModels = modelsMatch
    ? modelsMatch[1]
        .split(",")
        .map((m) => m.trim())
        .filter((m) => m.length > 0 && m.length <= 45)
        .slice(0, 16)
    : [];

  const vpnRequired =
    !isVpnProduct &&
    /(?:turn\s+on|use|need|require)[^\n]{0,30}\bvpn\b|\b(?:uk|us|vn)\s+vpn\b/i.test(
      normalized
    );

  const lines = normalized.split("\n");
  const seenWarnings = new Set<string>();
  const warnings: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (
      !/⚠️|important\s+notice|disclaimer|warranty\s+policy|no\s+warranty|do\s+not\s+delete\s+2fa|strictly\s+prohibited|read\s+(?:the\s+description\s+)?carefully/i.test(
        trimmed
      )
    ) {
      continue;
    }

    const cleaned = cleanProductTitle(
      trimmed.replace(/^[\s•\-\*⬤📌🔐⚠️🚫✅❌🔄🛡️]+/, "")
    );
    if (
      !cleaned ||
      /^(?:important\s+notice|notes?\s*&?\s*warranty\s+policy|disclaimer)\s*:?$/i.test(
        cleaned
      )
    ) {
      continue;
    }

    const key = cleaned.toLowerCase();
    if (!seenWarnings.has(key)) {
      seenWarnings.add(key);
      warnings.push(cleaned);
      if (warnings.length >= 6) break;
    }
  }

  const dedupedLines: string[] = [];
  let lastNonEmptyLower = "";
  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      if (dedupedLines[dedupedLines.length - 1] !== "") {
        dedupedLines.push("");
      }
      continue;
    }
    const lower = t.toLowerCase();
    if (lower === lastNonEmptyLower) continue;
    lastNonEmptyLower = lower;
    dedupedLines.push(line.trimEnd());
  }

  const cleanedBody = dedupedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();

  return {
    deliveryFormat,
    apiBaseUrl,
    apiModels,
    vpnRequired,
    warnings,
    cleanedBody,
  };
}

export function matchesPriceBucket(
  priceCents: number,
  bucket: PriceBucketId
): boolean {
  if (bucket === "under_2") return priceCents < 200;
  if (bucket === "2_to_5") return priceCents >= 200 && priceCents < 500;
  if (bucket === "5_to_15") return priceCents >= 500 && priceCents < 1500;
  if (bucket === "15_plus") return priceCents >= 1500;
  return true;
}

export function buildPageNumbers(
  currentPage: number,
  totalPages: number
): (number | "ellipsis")[] {
  if (totalPages <= 1) return [1];
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const pages = new Set<number>([1, totalPages]);
  for (
    let p = Math.max(2, currentPage - 1);
    p <= Math.min(totalPages - 1, currentPage + 1);
    p++
  ) {
    pages.add(p);
  }

  const sorted = Array.from(pages).sort((a, b) => a - b);
  const result: (number | "ellipsis")[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const val = sorted[i];
    const prev = sorted[i - 1];
    if (prev !== undefined && val - prev > 1) {
      result.push("ellipsis");
    }
    result.push(val);
  }

  return result;
}

export function isSafeImageUrl(raw: string): boolean {
  const val = raw.trim();
  if (!val || val.length > 1000) return false;
  if (val.startsWith("/")) {
    return !val.startsWith("//") && !/[\s"'<>]/.test(val);
  }
  try {
    const parsed = new URL(val);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}
