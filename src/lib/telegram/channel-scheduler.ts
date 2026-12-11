import crypto from "node:crypto";
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  type ChannelPostButton,
  type ChannelPostMediaType,
  type ChannelPostSource,
  type ChannelPostStatus,
  products,
  telegramChannelPosts,
  telegramChannels,
} from "@/db/schema";
import {
  getProductByIdWithStock,
  listProductsWithStock,
  type ProductWithStock,
} from "@/lib/catalog";
import { formatPriceUsdt } from "@/lib/format";
import {
  classifyProduct,
  cleanProductTitle,
} from "@/lib/product-catalog-meta";
import { getPublicTelegramBotHandle } from "@/lib/public-links";
import {
  type InlineKeyboardButton,
  type TelegramApiOptions,
  tgGetChat,
  tgPinChatMessage,
  tgSendDocumentUrl,
  tgSendMediaBuffer,
  tgSendMessage,
  tgSendPhotoUrl,
  tgSendVideoUrl,
} from "@/lib/telegram/api";
import {
  deleteChannelMediaIfUnused,
  getChannelMediaPreviewUrl,
  inferMediaTypeFromUrlOrExt,
  isValidSafeMediaFilename,
  readChannelMediaFile,
} from "@/lib/telegram/channel-media";
import {
  BULK_IMPORT_LIMIT,
  type ChannelAutomationStats,
  type ChannelDTO,
  type ChannelPostDTO,
  type ChannelProductOption,
} from "@/lib/telegram/channel-types";
import { getTelegramBotConfig } from "@/lib/telegram/config";
import { COLLECTION_ICONS, type BotLocale } from "@/lib/telegram/i18n";
import {
  escapeTelegramHtml,
  getPublicAppUrl,
  redactTelegramToken,
} from "@/lib/telegram/notify";

const DEFAULT_SLOT_TIMES = ["09:00", "14:00", "20:00"];
const BULK_INSERT_CHUNK_SIZE = 500;
const STUCK_PROCESSING_MS = 5 * 60 * 1000;
const SPOTLIGHT_QUIET_WINDOW_MS = 30 * 60 * 1000;

export interface BulkParsedPost {
  contentHtml: string;
  imageUrl?: string | null;
  mediaType?: ChannelPostMediaType;
  productSlug?: string | null;
  productId?: string | null;
  buttons?: ChannelPostButton[];
  scheduledAt?: Date | null;
  pinMessage?: boolean;
  disableNotification?: boolean;
  autoBuyButton?: boolean;
  skipIfOutOfStock?: boolean;
}

export function normalizeChannelChatId(raw: string): string | null {
  let trimmed = raw.trim();
  if (!trimmed) return null;

  // Accept t.me/channel_name or https://t.me/channel_name links
  const linkMatch = trimmed.match(/^(?:https?:\/\/)?t\.me\/([A-Za-z0-9_]{4,64})\/?$/i);
  if (linkMatch) {
    trimmed = `@${linkMatch[1]}`;
  }

  if (/^-?\d{5,20}$/.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.startsWith("@")) {
    return /^@[A-Za-z0-9_]{4,64}$/.test(trimmed) ? trimmed : null;
  }

  if (/^[A-Za-z0-9_]{4,64}$/.test(trimmed)) {
    return `@${trimmed}`;
  }

  return null;
}

export function normalizeSlotTimes(input: string[] | string): string[] {
  const rawItems = Array.isArray(input)
    ? input
    : input
        .split(/[\r\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const valid = new Set<string>();
  for (const item of rawItems) {
    const match = item.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!match) continue;
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      valid.add(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    }
  }

  const sorted = Array.from(valid).sort();
  return sorted.length > 0 ? sorted : [...DEFAULT_SLOT_TIMES];
}

export function isValidTimezone(tz: string): boolean {
  const trimmed = tz.trim();
  if (!trimmed) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

function getZonedDateParts(
  date: Date,
  timeZone: string
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const lookup = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  let hour = lookup("hour");
  if (hour === 24) hour = 0;

  return {
    year: lookup("year"),
    month: lookup("month"),
    day: lookup("day"),
    hour,
    minute: lookup("minute"),
    second: lookup("second"),
  };
}

export function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const targetUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guess = targetUtcMs;

  // Two-pass adjustment accurately handles DST boundaries without extra dependencies
  for (let i = 0; i < 2; i++) {
    const p = getZonedDateParts(new Date(guess), timeZone);
    const asUtcMs = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second,
      0
    );
    const diff = targetUtcMs - asUtcMs;
    if (diff === 0) break;
    guess += diff;
  }

  return new Date(guess);
}

export function computeNextSlotDates(params: {
  count: number;
  slotTimes: string[];
  timezone: string;
  startAfter?: Date;
  existingSlotMinutes?: Set<number>;
}): Date[] {
  const count = Math.max(0, Math.min(params.count, BULK_IMPORT_LIMIT));
  if (count === 0) return [];

  const tz = isValidTimezone(params.timezone) ? params.timezone : "UTC";
  const slots = normalizeSlotTimes(params.slotTimes).map((s) => {
    const [h, m] = s.split(":").map(Number);
    return { hour: h, minute: m };
  });

  const startAfter = params.startAfter ?? new Date();
  const minMs = startAfter.getTime();
  const occupied = new Set(params.existingSlotMinutes ?? []);
  const startParts = getZonedDateParts(startAfter, tz);
  const baseDateUtc = Date.UTC(
    startParts.year,
    startParts.month - 1,
    startParts.day,
    0,
    0,
    0,
    0
  );

  const results: Date[] = [];
  // Upper safety cap: allow enough days for 10,000+ posts even at 1 post/day
  const maxDays = Math.ceil(count / slots.length) + 365;

  for (let dayOffset = 0; dayOffset < maxDays && results.length < count; dayOffset++) {
    const dayRef = new Date(baseDateUtc + dayOffset * 86_400_000);
    const y = dayRef.getUTCFullYear();
    const m = dayRef.getUTCMonth() + 1;
    const d = dayRef.getUTCDate();

    for (const slot of slots) {
      if (results.length >= count) break;
      const candidate = zonedWallTimeToUtc(y, m, d, slot.hour, slot.minute, tz);
      const ms = candidate.getTime();
      if (ms < minMs) continue;
      const minuteKey = Math.floor(ms / 60_000);
      if (occupied.has(minuteKey)) continue;
      occupied.add(minuteKey);
      results.push(candidate);
    }
  }

  return results;
}

export function isPublicHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return (
      host !== "localhost" &&
      host !== "127.0.0.1" &&
      !host.endsWith(".localhost")
    );
  } catch {
    return false;
  }
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\r") {
      if (csvText[i + 1] === "\n") {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

function parseOptionalDate(val: unknown): Date | null {
  if (typeof val !== "string" || !val.trim()) return null;
  const parsed = new Date(val.trim());
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseOptionalBool(val: unknown): boolean | undefined {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const norm = val.trim().toLowerCase();
    if (norm === "true" || norm === "1" || norm === "yes") return true;
    if (norm === "false" || norm === "0" || norm === "no") return false;
  }
  return undefined;
}

function sanitizeButtons(raw: unknown): ChannelPostButton[] {
  if (!Array.isArray(raw)) return [];
  const clean: ChannelPostButton[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const text = typeof rec.text === "string" ? rec.text.trim() : "";
    const url = typeof rec.url === "string" ? rec.url.trim() : "";
    if (text && isPublicHttpUrl(url)) {
      clean.push({ text: text.slice(0, 64), url });
    }
    if (clean.length >= 4) break;
  }
  return clean;
}

export function parseBulkPostsInput(params: {
  format?: "auto" | "json" | "csv" | "lines";
  text: string;
}): BulkParsedPost[] {
  const trimmed = params.text.trim();
  if (!trimmed) return [];

  let fmt = params.format ?? "auto";
  if (fmt === "auto") {
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      fmt = "json";
    } else {
      const firstLine = trimmed.split(/\r?\n/, 1)[0]?.toLowerCase() ?? "";
      if (firstLine.includes(",") && firstLine.startsWith("content")) {
        fmt = "csv";
      } else {
        fmt = "lines";
      }
    }
  }

  if (fmt === "json") {
    const parsedJson = JSON.parse(trimmed) as unknown;
    const arr = Array.isArray(parsedJson)
      ? parsedJson
      : parsedJson &&
          typeof parsedJson === "object" &&
          Array.isArray((parsedJson as Record<string, unknown>).posts)
        ? ((parsedJson as Record<string, unknown>).posts as unknown[])
        : null;

    if (!arr) {
      throw new Error("JSON bulk import must be an array or { posts: [...] }");
    }

    const out: BulkParsedPost[] = [];
    for (const entry of arr) {
      if (typeof entry === "string") {
        const c = entry.trim();
        if (c) out.push({ contentHtml: c });
        continue;
      }
      if (!entry || typeof entry !== "object") continue;
      const obj = entry as Record<string, unknown>;
      const rawContent =
        (typeof obj.contentHtml === "string" && obj.contentHtml) ||
        (typeof obj.content_html === "string" && obj.content_html) ||
        (typeof obj.content === "string" && obj.content) ||
        (typeof obj.text === "string" && obj.text) ||
        "";
      const contentHtml = rawContent.trim();
      if (!contentHtml) continue;

      const imageUrlRaw =
        (typeof obj.mediaUrl === "string" && obj.mediaUrl) ||
        (typeof obj.media_url === "string" && obj.media_url) ||
        (typeof obj.fileUrl === "string" && obj.fileUrl) ||
        (typeof obj.file_url === "string" && obj.file_url) ||
        (typeof obj.imageUrl === "string" && obj.imageUrl) ||
        (typeof obj.image_url === "string" && obj.image_url) ||
        "";
      const rawMediaType =
        (typeof obj.mediaType === "string" && obj.mediaType) ||
        (typeof obj.media_type === "string" && obj.media_type) ||
        "";
      const productSlugRaw =
        (typeof obj.productSlug === "string" && obj.productSlug) ||
        (typeof obj.product_slug === "string" && obj.product_slug) ||
        "";
      const productIdRaw =
        (typeof obj.productId === "string" && obj.productId) ||
        (typeof obj.product_id === "string" && obj.product_id) ||
        "";

      const buttons = sanitizeButtons(obj.buttons);
      if (buttons.length === 0) {
        const btnText =
          (typeof obj.buttonText === "string" && obj.buttonText.trim()) ||
          (typeof obj.button_text === "string" && obj.button_text.trim()) ||
          "";
        const btnUrl =
          (typeof obj.buttonUrl === "string" && obj.buttonUrl.trim()) ||
          (typeof obj.button_url === "string" && obj.button_url.trim()) ||
          "";
        if (btnText && isPublicHttpUrl(btnUrl)) {
          buttons.push({ text: btnText.slice(0, 64), url: btnUrl });
        }
      }

      const cleanImageUrl = isPublicHttpUrl(imageUrlRaw) ? imageUrlRaw.trim() : null;
      const normalizedMediaType: ChannelPostMediaType | undefined =
        rawMediaType === "photo" ||
        rawMediaType === "video" ||
        rawMediaType === "document"
          ? rawMediaType
          : cleanImageUrl
            ? inferMediaTypeFromUrlOrExt(cleanImageUrl)
            : undefined;

      out.push({
        contentHtml,
        imageUrl: cleanImageUrl,
        mediaType: normalizedMediaType,
        productSlug: productSlugRaw.trim() || null,
        productId: productIdRaw.trim() || null,
        buttons,
        scheduledAt: parseOptionalDate(obj.scheduledAt ?? obj.scheduled_at),
        pinMessage: parseOptionalBool(obj.pinMessage ?? obj.pin),
        disableNotification: parseOptionalBool(
          obj.disableNotification ?? obj.silent
        ),
        autoBuyButton: parseOptionalBool(obj.autoBuyButton ?? obj.auto_buy),
        skipIfOutOfStock: parseOptionalBool(
          obj.skipIfOutOfStock ?? obj.skip_oos
        ),
      });
    }
    return out;
  }

  if (fmt === "csv") {
    const rows = parseCsvRows(trimmed);
    if (rows.length === 0) return [];
    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const idx = (names: string[]) =>
      headers.findIndex((h) => names.includes(h));

    const contentIdx = idx(["content", "content_html", "text", "message"]);
    if (contentIdx === -1) {
      throw new Error("CSV header must include a 'content' column");
    }

    const imgIdx = idx(["media_url", "file_url", "image_url", "image", "photo_url"]);
    const mediaTypeIdx = idx(["media_type"]);
    const slugIdx = idx(["product_slug", "slug"]);
    const pidIdx = idx(["product_id"]);
    const btnTextIdx = idx(["button_text", "cta_text"]);
    const btnUrlIdx = idx(["button_url", "cta_url"]);
    const schedIdx = idx(["scheduled_at", "schedule_at", "publish_at"]);
    const pinIdx = idx(["pin", "pin_message"]);

    const out: BulkParsedPost[] = [];
    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r];
      const contentHtml = (cells[contentIdx] ?? "").trim();
      if (!contentHtml) continue;

      const imgRaw = imgIdx >= 0 ? (cells[imgIdx] ?? "").trim() : "";
      const cleanCsvMediaUrl = isPublicHttpUrl(imgRaw) ? imgRaw : null;
      const csvMediaTypeRaw =
        mediaTypeIdx >= 0 ? (cells[mediaTypeIdx] ?? "").trim().toLowerCase() : "";
      const csvMediaType: ChannelPostMediaType | undefined =
        csvMediaTypeRaw === "photo" ||
        csvMediaTypeRaw === "video" ||
        csvMediaTypeRaw === "document"
          ? csvMediaTypeRaw
          : cleanCsvMediaUrl
            ? inferMediaTypeFromUrlOrExt(cleanCsvMediaUrl)
            : undefined;
      const btnText = btnTextIdx >= 0 ? (cells[btnTextIdx] ?? "").trim() : "";
      const btnUrl = btnUrlIdx >= 0 ? (cells[btnUrlIdx] ?? "").trim() : "";

      out.push({
        contentHtml,
        imageUrl: cleanCsvMediaUrl,
        mediaType: csvMediaType,
        productSlug: slugIdx >= 0 ? (cells[slugIdx] ?? "").trim() || null : null,
        productId: pidIdx >= 0 ? (cells[pidIdx] ?? "").trim() || null : null,
        buttons:
          btnText && isPublicHttpUrl(btnUrl)
            ? [{ text: btnText.slice(0, 64), url: btnUrl }]
            : [],
        scheduledAt: schedIdx >= 0 ? parseOptionalDate(cells[schedIdx]) : null,
        pinMessage: pinIdx >= 0 ? parseOptionalBool(cells[pinIdx]) : undefined,
      });
    }
    return out;
  }

  // Lines or "---" separated blocks
  const hasSeparator = /\r?\n---\r?\n/.test(trimmed);
  const blocks = hasSeparator
    ? trimmed.split(/\r?\n---\r?\n/)
    : trimmed.split(/\r?\n/);

  return blocks
    .map((b) => b.trim())
    .filter(Boolean)
    .map((contentHtml) => ({ contentHtml }));
}

export function buildBotProductDeepLink(
  botHandle: string,
  productId?: string | null
): string {
  const cleanHandle = botHandle.replace(/^@/, "").trim() || "grenshopify_bot";
  if (productId && /^[A-Za-z0-9_-]{1,62}$/.test(productId)) {
    return `https://t.me/${cleanHandle}?start=p_${productId}`;
  }
  return `https://t.me/${cleanHandle}?start=shop`;
}

export function renderChannelPostContent(params: {
  contentHtml: string;
  footerHtml?: string | null;
  product?: ProductWithStock | null;
  locale: BotLocale;
  botHandle: string;
  supportUsername: string;
  appUrl: string;
}): string {
  const isPt = params.locale === "pt-BR";
  const prod = params.product;
  const cleanTitle = prod
    ? cleanProductTitle(isPt ? prod.titlePt : prod.titleEn)
    : "";
  const priceText = prod ? formatPriceUsdt(prod.priceCents) : "";
  const stockText = prod
    ? prod.availableStock === null
      ? isPt
        ? "Disponível"
        : "Available"
      : prod.availableStock > 0
        ? String(prod.availableStock)
        : isPt
          ? "Esgotado"
          : "Out of stock"
    : "";
  const botUrl = buildBotProductDeepLink(params.botHandle, prod?.id);
  const shopUrl = prod
    ? `${params.appUrl}/${isPt ? "pt-BR" : "en"}/products/${prod.slug}`
    : `${params.appUrl}/${isPt ? "pt-BR" : "en"}`;

  let text = params.contentHtml
    .replaceAll("{{title}}", escapeTelegramHtml(cleanTitle))
    .replaceAll("{{price}}", escapeTelegramHtml(priceText))
    .replaceAll("{{stock}}", escapeTelegramHtml(stockText))
    .replaceAll("{{bot_url}}", escapeTelegramHtml(botUrl))
    .replaceAll("{{shop_url}}", escapeTelegramHtml(shopUrl))
    .replaceAll(
      "{{support}}",
      escapeTelegramHtml(`@${params.supportUsername.replace(/^@/, "")}`)
    )
    .trim();

  const footer = params.footerHtml?.trim();
  if (footer && !text.includes(footer)) {
    text = `${text}\n\n${footer}`;
  }

  return text;
}

export function buildSpotlightPost(params: {
  product: ProductWithStock;
  locale: BotLocale;
  botHandle: string;
  footerHtml?: string | null;
}): { contentHtml: string; buttons: ChannelPostButton[] } {
  const isPt = params.locale === "pt-BR";
  const p = params.product;
  const meta = classifyProduct(p);
  const icon = COLLECTION_ICONS[meta.collection] ?? "⚡";
  const title = cleanProductTitle(isPt ? p.titlePt : p.titleEn);
  const summary = (isPt ? p.summaryPt : p.summaryEn).trim();
  const price = formatPriceUsdt(p.priceCents);
  const estimate = isPt ? p.deliveryEstimatePt : p.deliveryEstimateEn;
  const warranty = isPt ? meta.warrantyLabelPt : meta.warrantyLabelEn;
  const stockStr =
    p.availableStock === null
      ? isPt
        ? "Sob demanda / Instantâneo"
        : "Ready for order"
      : `${p.availableStock} ${isPt ? "em estoque" : "in stock"}`;

  const lines: string[] = [
    `${icon} <b>${escapeTelegramHtml(title)}</b>`,
    `<i>${escapeTelegramHtml(meta.brandLabel)}</i>`,
    ``,
    `💵 <b>${escapeTelegramHtml(price)}</b>  ·  📦 ${escapeTelegramHtml(stockStr)}`,
    `⚡ ${isPt ? "Entrega" : "Delivery"}: <b>${escapeTelegramHtml(estimate)}</b>`,
  ];

  const details: string[] = [];
  if (meta.duration) details.push(`⏱ ${escapeTelegramHtml(meta.duration)}`);
  if (warranty) details.push(`🛡 ${escapeTelegramHtml(warranty)}`);
  if (details.length > 0) {
    lines.push(details.join("  ·  "));
  }

  if (summary && summary !== title) {
    const trimmedSummary =
      summary.length > 220 ? `${summary.slice(0, 217)}...` : summary;
    lines.push("");
    lines.push(escapeTelegramHtml(trimmedSummary));
  }

  if (params.footerHtml?.trim()) {
    lines.push("");
    lines.push(params.footerHtml.trim());
  }

  const buyUrl = buildBotProductDeepLink(params.botHandle, p.id);
  const buttons: ChannelPostButton[] = isPublicHttpUrl(buyUrl)
    ? [
        {
          text: isPt
            ? `🛒 Comprar por ${price}`
            : `🛒 Get Now — ${price}`,
          url: buyUrl,
        },
      ]
    : [];

  return {
    contentHtml: lines.join("\n"),
    buttons,
  };
}

function buildPostInlineKeyboard(params: {
  customButtons: ChannelPostButton[];
  autoBuyButton: boolean;
  product: ProductWithStock | null;
  locale: BotLocale;
  botHandle: string;
}): InlineKeyboardButton[][] {
  const isPt = params.locale === "pt-BR";
  const rows: InlineKeyboardButton[][] = [];

  for (const btn of params.customButtons) {
    if (btn.text.trim() && isPublicHttpUrl(btn.url)) {
      rows.push([{ text: btn.text.trim().slice(0, 64), url: btn.url.trim() }]);
    }
  }

  if (params.autoBuyButton && params.product) {
    const url = buildBotProductDeepLink(params.botHandle, params.product.id);
    if (isPublicHttpUrl(url)) {
      const price = formatPriceUsdt(params.product.priceCents);
      rows.push([
        {
          text: isPt ? `🛒 Comprar — ${price}` : `🛒 Buy Now — ${price}`,
          url,
        },
      ]);
    }
  }

  return rows;
}

export async function listChannelsWithCounts(): Promise<ChannelDTO[]> {
  const [channels, countRows] = await Promise.all([
    db.select().from(telegramChannels).orderBy(asc(telegramChannels.createdAt)),
    db
      .select({
        channelId: telegramChannelPosts.channelId,
        scheduledCount: sql<number>`coalesce(sum(case when ${telegramChannelPosts.status} = 'scheduled' then 1 else 0 end), 0)::int`,
        sentCount: sql<number>`coalesce(sum(case when ${telegramChannelPosts.status} = 'sent' then 1 else 0 end), 0)::int`,
        failedCount: sql<number>`coalesce(sum(case when ${telegramChannelPosts.status} = 'failed' then 1 else 0 end), 0)::int`,
      })
      .from(telegramChannelPosts)
      .groupBy(telegramChannelPosts.channelId),
  ]);

  const countsMap = new Map(countRows.map((r) => [r.channelId, r]));

  return channels.map((ch) => {
    const counts = countsMap.get(ch.id);
    return {
      id: ch.id,
      name: ch.name,
      chatId: ch.chatId,
      locale: ch.locale === "pt-BR" ? "pt-BR" : "en",
      timezone: ch.timezone,
      enabled: ch.enabled,
      slotTimes: ch.slotTimes,
      autoSpotlightEnabled: ch.autoSpotlightEnabled,
      spotlightIntervalHours: ch.spotlightIntervalHours,
      spotlightCooldownDays: ch.spotlightCooldownDays,
      spotlightFeaturedOnly: ch.spotlightFeaturedOnly,
      lastSpotlightAt: ch.lastSpotlightAt?.toISOString() ?? null,
      defaultFooterHtml: ch.defaultFooterHtml ?? null,
      lastPostedAt: ch.lastPostedAt?.toISOString() ?? null,
      lastError: ch.lastError ?? null,
      scheduledCount: counts?.scheduledCount ?? 0,
      sentCount: counts?.sentCount ?? 0,
      failedCount: counts?.failedCount ?? 0,
      createdAt: ch.createdAt.toISOString(),
      updatedAt: ch.updatedAt.toISOString(),
    };
  });
}

export async function createChannel(input: {
  name: string;
  chatId: string;
  locale: BotLocale;
  timezone: string;
  enabled: boolean;
  slotTimes: string[] | string;
  autoSpotlightEnabled: boolean;
  spotlightIntervalHours: number;
  spotlightCooldownDays: number;
  spotlightFeaturedOnly: boolean;
  defaultFooterHtml?: string | null;
}) {
  const normalizedChatId = normalizeChannelChatId(input.chatId);
  if (!normalizedChatId) {
    throw new Error(
      "Invalid channel ID/username. Use @channel_username or -1001234567890."
    );
  }
  const tz = input.timezone.trim() || "UTC";
  if (!isValidTimezone(tz)) {
    throw new Error(`Invalid IANA timezone: ${tz}`);
  }

  const [created] = await db
    .insert(telegramChannels)
    .values({
      id: crypto.randomUUID(),
      name: input.name.trim(),
      chatId: normalizedChatId,
      locale: input.locale,
      timezone: tz,
      enabled: input.enabled,
      slotTimes: normalizeSlotTimes(input.slotTimes),
      autoSpotlightEnabled: input.autoSpotlightEnabled,
      spotlightIntervalHours: Math.max(
        1,
        Math.min(168, Math.round(input.spotlightIntervalHours))
      ),
      spotlightCooldownDays: Math.max(
        1,
        Math.min(90, Math.round(input.spotlightCooldownDays))
      ),
      spotlightFeaturedOnly: input.spotlightFeaturedOnly,
      defaultFooterHtml: input.defaultFooterHtml?.trim() || null,
    })
    .returning();

  return created;
}

export async function updateChannel(
  id: string,
  input: {
    name?: string;
    chatId?: string;
    locale?: BotLocale;
    timezone?: string;
    enabled?: boolean;
    slotTimes?: string[] | string;
    autoSpotlightEnabled?: boolean;
    spotlightIntervalHours?: number;
    spotlightCooldownDays?: number;
    spotlightFeaturedOnly?: boolean;
    defaultFooterHtml?: string | null;
  }
) {
  const [existing] = await db
    .select()
    .from(telegramChannels)
    .where(eq(telegramChannels.id, id))
    .limit(1);
  if (!existing) {
    throw new Error("Channel not found");
  }

  let normalizedChatId = existing.chatId;
  if (input.chatId !== undefined) {
    const parsed = normalizeChannelChatId(input.chatId);
    if (!parsed) {
      throw new Error(
        "Invalid channel ID/username. Use @channel_username or -1001234567890."
      );
    }
    normalizedChatId = parsed;
  }

  let tz = existing.timezone;
  if (input.timezone !== undefined) {
    const candidate = input.timezone.trim() || "UTC";
    if (!isValidTimezone(candidate)) {
      throw new Error(`Invalid IANA timezone: ${candidate}`);
    }
    tz = candidate;
  }

  const [updated] = await db
    .update(telegramChannels)
    .set({
      name: input.name !== undefined ? input.name.trim() : existing.name,
      chatId: normalizedChatId,
      locale: input.locale ?? existing.locale,
      timezone: tz,
      enabled: input.enabled ?? existing.enabled,
      slotTimes:
        input.slotTimes !== undefined
          ? normalizeSlotTimes(input.slotTimes)
          : existing.slotTimes,
      autoSpotlightEnabled:
        input.autoSpotlightEnabled ?? existing.autoSpotlightEnabled,
      spotlightIntervalHours:
        input.spotlightIntervalHours !== undefined
          ? Math.max(1, Math.min(168, Math.round(input.spotlightIntervalHours)))
          : existing.spotlightIntervalHours,
      spotlightCooldownDays:
        input.spotlightCooldownDays !== undefined
          ? Math.max(1, Math.min(90, Math.round(input.spotlightCooldownDays)))
          : existing.spotlightCooldownDays,
      spotlightFeaturedOnly:
        input.spotlightFeaturedOnly ?? existing.spotlightFeaturedOnly,
      defaultFooterHtml:
        input.defaultFooterHtml !== undefined
          ? input.defaultFooterHtml?.trim() || null
          : existing.defaultFooterHtml,
      updatedAt: new Date(),
    })
    .where(eq(telegramChannels.id, id))
    .returning();

  return updated;
}

export async function deleteChannel(id: string) {
  const attached = await db
    .select({ mediaFilePath: telegramChannelPosts.mediaFilePath })
    .from(telegramChannelPosts)
    .where(eq(telegramChannelPosts.channelId, id));

  const [deleted] = await db
    .delete(telegramChannels)
    .where(eq(telegramChannels.id, id))
    .returning();

  if (deleted) {
    const files = Array.from(
      new Set(
        attached
          .map((r) => r.mediaFilePath)
          .filter((f): f is string => Boolean(f))
      )
    );
    for (const file of files) {
      await deleteChannelMediaIfUnused(file);
    }
  }
  return Boolean(deleted);
}

export async function getChannelAutomationStats(): Promise<ChannelAutomationStats> {
  const now = new Date();
  const [chStats] = await db
    .select({
      totalChannels: sql<number>`count(*)::int`,
      enabledChannels: sql<number>`coalesce(sum(case when ${telegramChannels.enabled} then 1 else 0 end), 0)::int`,
    })
    .from(telegramChannels);

  const [postStats] = await db
    .select({
      scheduledPosts: sql<number>`coalesce(sum(case when ${telegramChannelPosts.status} = 'scheduled' then 1 else 0 end), 0)::int`,
      sentPosts: sql<number>`coalesce(sum(case when ${telegramChannelPosts.status} = 'sent' then 1 else 0 end), 0)::int`,
      failedPosts: sql<number>`coalesce(sum(case when ${telegramChannelPosts.status} = 'failed' then 1 else 0 end), 0)::int`,
      skippedOosPosts: sql<number>`coalesce(sum(case when ${telegramChannelPosts.status} = 'skipped_oos' then 1 else 0 end), 0)::int`,
    })
    .from(telegramChannelPosts);

  const [dueStats] = await db
    .select({
      dueNowPosts: sql<number>`count(*)::int`,
    })
    .from(telegramChannelPosts)
    .innerJoin(
      telegramChannels,
      eq(telegramChannelPosts.channelId, telegramChannels.id)
    )
    .where(
      and(
        eq(telegramChannelPosts.status, "scheduled"),
        eq(telegramChannels.enabled, true),
        lte(telegramChannelPosts.scheduledAt, now)
      )
    );

  return {
    totalChannels: chStats?.totalChannels ?? 0,
    enabledChannels: chStats?.enabledChannels ?? 0,
    scheduledPosts: postStats?.scheduledPosts ?? 0,
    sentPosts: postStats?.sentPosts ?? 0,
    failedPosts: postStats?.failedPosts ?? 0,
    skippedOosPosts: postStats?.skippedOosPosts ?? 0,
    dueNowPosts: dueStats?.dueNowPosts ?? 0,
  };
}

export async function listChannelPosts(filters?: {
  channelId?: string;
  status?: ChannelPostStatus | "all";
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<{
  posts: ChannelPostDTO[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const page = Math.max(1, filters?.page ?? 1);
  const pageSize = Math.max(5, Math.min(100, filters?.pageSize ?? 25));
  const conditions = [];

  if (filters?.channelId && filters.channelId !== "all") {
    conditions.push(eq(telegramChannelPosts.channelId, filters.channelId));
  }
  if (filters?.status && filters.status !== "all") {
    conditions.push(eq(telegramChannelPosts.status, filters.status));
  }
  const search = filters?.search?.trim();
  if (search) {
    conditions.push(ilike(telegramChannelPosts.contentHtml, `%${search}%`));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(telegramChannelPosts)
    .where(whereClause);

  const total = countRow?.total ?? 0;
  const rows = await db
    .select({
      post: telegramChannelPosts,
      channelName: telegramChannels.name,
      channelChatId: telegramChannels.chatId,
      productTitle: products.titleEn,
      productSlug: products.slug,
    })
    .from(telegramChannelPosts)
    .innerJoin(
      telegramChannels,
      eq(telegramChannelPosts.channelId, telegramChannels.id)
    )
    .leftJoin(products, eq(telegramChannelPosts.productId, products.id))
    .where(whereClause)
    .orderBy(asc(telegramChannelPosts.scheduledAt), desc(telegramChannelPosts.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    posts: rows.map((r) => ({
      id: r.post.id,
      channelId: r.post.channelId,
      channelName: r.channelName,
      channelChatId: r.channelChatId,
      productId: r.post.productId ?? null,
      productTitle: r.productTitle ?? null,
      productSlug: r.productSlug ?? null,
      source: r.post.source,
      contentHtml: r.post.contentHtml,
      imageUrl: r.post.imageUrl ?? null,
      mediaType:
        r.post.mediaType !== "none"
          ? r.post.mediaType
          : r.post.imageUrl
            ? "photo"
            : "none",
      mediaFilePath: r.post.mediaFilePath ?? null,
      mediaFileName: r.post.mediaFileName ?? null,
      mediaMimeType: r.post.mediaMimeType ?? null,
      mediaSizeBytes: r.post.mediaSizeBytes ?? null,
      mediaPreviewUrl: getChannelMediaPreviewUrl(r.post.mediaFilePath),
      buttons: r.post.buttons,
      autoBuyButton: r.post.autoBuyButton,
      skipIfOutOfStock: r.post.skipIfOutOfStock,
      disableWebPagePreview: r.post.disableWebPagePreview,
      disableNotification: r.post.disableNotification,
      pinMessage: r.post.pinMessage,
      status: r.post.status,
      scheduledAt: r.post.scheduledAt.toISOString(),
      sentAt: r.post.sentAt?.toISOString() ?? null,
      telegramMessageId: r.post.telegramMessageId ?? null,
      attempts: r.post.attempts,
      lastError: r.post.lastError ?? null,
      createdAt: r.post.createdAt.toISOString(),
      updatedAt: r.post.updatedAt.toISOString(),
    })),
    total,
    page,
    pageSize,
  };
}

export async function listChannelProductOptions(): Promise<ChannelProductOption[]> {
  const all = await listProductsWithStock();
  return all.map((p) => ({
    id: p.id,
    slug: p.slug,
    titleEn: cleanProductTitle(p.titleEn),
    priceCents: p.priceCents,
    availableStock: p.availableStock,
    featured: p.featured,
  }));
}

async function getOccupiedSlotMinutes(channelId: string): Promise<Set<number>> {
  const rows = await db
    .select({ scheduledAt: telegramChannelPosts.scheduledAt })
    .from(telegramChannelPosts)
    .where(
      and(
        eq(telegramChannelPosts.channelId, channelId),
        inArray(telegramChannelPosts.status, ["scheduled", "processing"]),
        gte(telegramChannelPosts.scheduledAt, new Date(Date.now() - 60_000))
      )
    );

  return new Set(rows.map((r) => Math.floor(r.scheduledAt.getTime() / 60_000)));
}

export async function createChannelPost(input: {
  channelId: string;
  productId?: string | null;
  contentHtml: string;
  imageUrl?: string | null;
  mediaType?: ChannelPostMediaType;
  mediaFilePath?: string | null;
  mediaFileName?: string | null;
  mediaMimeType?: string | null;
  mediaSizeBytes?: number | null;
  buttons?: ChannelPostButton[];
  autoBuyButton?: boolean;
  skipIfOutOfStock?: boolean;
  disableWebPagePreview?: boolean;
  disableNotification?: boolean;
  pinMessage?: boolean;
  scheduleMode: "exact" | "next_slot" | "draft";
  scheduledAt?: Date | null;
}) {
  const [channel] = await db
    .select()
    .from(telegramChannels)
    .where(eq(telegramChannels.id, input.channelId))
    .limit(1);
  if (!channel) {
    throw new Error("Target channel not found");
  }

  let resolvedScheduledAt = input.scheduledAt ?? new Date();
  if (input.scheduleMode === "next_slot") {
    const occupied = await getOccupiedSlotMinutes(channel.id);
    const [nextSlot] = computeNextSlotDates({
      count: 1,
      slotTimes: channel.slotTimes,
      timezone: channel.timezone,
      startAfter: new Date(),
      existingSlotMinutes: occupied,
    });
    resolvedScheduledAt = nextSlot ?? new Date();
  }

  const cleanButtons = (input.buttons ?? [])
    .filter((b) => b.text.trim() && isPublicHttpUrl(b.url))
    .map((b) => ({ text: b.text.trim().slice(0, 64), url: b.url.trim() }));

  const safeMediaFile =
    input.mediaFilePath && isValidSafeMediaFilename(input.mediaFilePath)
      ? input.mediaFilePath
      : null;

  const cleanImage =
    !safeMediaFile && input.imageUrl && isPublicHttpUrl(input.imageUrl)
      ? input.imageUrl.trim()
      : null;

  let resolvedMediaType: ChannelPostMediaType = input.mediaType ?? "none";
  if (safeMediaFile) {
    if (resolvedMediaType === "none") {
      resolvedMediaType = inferMediaTypeFromUrlOrExt(
        input.mediaFileName || safeMediaFile
      );
    }
  } else if (cleanImage) {
    if (resolvedMediaType === "none") {
      resolvedMediaType = inferMediaTypeFromUrlOrExt(cleanImage);
    }
  } else {
    resolvedMediaType = "none";
  }

  const [created] = await db
    .insert(telegramChannelPosts)
    .values({
      id: crypto.randomUUID(),
      channelId: channel.id,
      productId: input.productId?.trim() || null,
      source: "manual",
      contentHtml: input.contentHtml.trim(),
      imageUrl: cleanImage,
      mediaType: resolvedMediaType,
      mediaFilePath: safeMediaFile,
      mediaFileName: safeMediaFile ? input.mediaFileName?.slice(0, 120) ?? null : null,
      mediaMimeType: safeMediaFile ? input.mediaMimeType?.slice(0, 120) ?? null : null,
      mediaSizeBytes: safeMediaFile ? input.mediaSizeBytes ?? null : null,
      buttons: cleanButtons,
      autoBuyButton: input.autoBuyButton ?? true,
      skipIfOutOfStock: input.skipIfOutOfStock ?? true,
      disableWebPagePreview: input.disableWebPagePreview ?? true,
      disableNotification: input.disableNotification ?? false,
      pinMessage: input.pinMessage ?? false,
      status: input.scheduleMode === "draft" ? "draft" : "scheduled",
      scheduledAt: resolvedScheduledAt,
    })
    .returning();

  return created;
}

export async function bulkImportChannelPosts(input: {
  channelId: string;
  format?: "auto" | "json" | "csv" | "lines";
  rawText: string;
  scheduleStrategy: "channel_slots" | "interval_minutes";
  intervalMinutes?: number;
  startAt?: Date | null;
  shuffle?: boolean;
  defaultProductId?: string | null;
  mediaType?: ChannelPostMediaType;
  mediaFilePath?: string | null;
  mediaFileName?: string | null;
  mediaMimeType?: string | null;
  mediaSizeBytes?: number | null;
  defaultImageUrl?: string | null;
  autoBuyButton?: boolean;
  skipIfOutOfStock?: boolean;
  disableWebPagePreview?: boolean;
  disableNotification?: boolean;
}) {
  const [channel] = await db
    .select()
    .from(telegramChannels)
    .where(eq(telegramChannels.id, input.channelId))
    .limit(1);
  if (!channel) {
    throw new Error("Target channel not found");
  }

  const parsed = parseBulkPostsInput({
    format: input.format,
    text: input.rawText,
  });

  if (parsed.length === 0) {
    throw new Error("No valid posts were found in the import input");
  }
  if (parsed.length > BULK_IMPORT_LIMIT) {
    throw new Error(
      `Bulk import is capped at ${BULK_IMPORT_LIMIT.toLocaleString()} posts per batch (received ${parsed.length.toLocaleString()})`
    );
  }

  const working = [...parsed];
  if (input.shuffle) {
    for (let i = working.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [working[i], working[j]] = [working[j], working[i]];
    }
  }

  // Resolve any product slugs in a single DB query
  const slugs = Array.from(
    new Set(
      working
        .map((p) => p.productSlug)
        .filter((s): s is string => Boolean(s))
    )
  );
  const slugToId = new Map<string, string>();
  if (slugs.length > 0) {
    const prodRows = await db
      .select({ id: products.id, slug: products.slug })
      .from(products)
      .where(inArray(products.slug, slugs));
    for (const r of prodRows) {
      slugToId.set(r.slug, r.id);
    }
  }

  const startAt = input.startAt ?? new Date();
  const needsAutoSlotCount = working.filter((p) => !p.scheduledAt).length;

  let slotDates: Date[] = [];
  if (needsAutoSlotCount > 0) {
    if (input.scheduleStrategy === "interval_minutes") {
      const stepMs = Math.max(1, input.intervalMinutes ?? 60) * 60_000;
      const startMs = startAt.getTime();
      slotDates = Array.from(
        { length: needsAutoSlotCount },
        (_, i) => new Date(startMs + i * stepMs)
      );
    } else {
      const occupied = await getOccupiedSlotMinutes(channel.id);
      slotDates = computeNextSlotDates({
        count: needsAutoSlotCount,
        slotTimes: channel.slotTimes,
        timezone: channel.timezone,
        startAfter: startAt,
        existingSlotMinutes: occupied,
      });
    }
  }

  const sharedMediaFile =
    input.mediaFilePath && isValidSafeMediaFilename(input.mediaFilePath)
      ? input.mediaFilePath
      : null;
  const sharedImageUrl =
    !sharedMediaFile && input.defaultImageUrl && isPublicHttpUrl(input.defaultImageUrl)
      ? input.defaultImageUrl.trim()
      : null;

  let slotIdx = 0;
  const rowsToInsert = working.map((item) => {
    const scheduledAt =
      item.scheduledAt ?? slotDates[slotIdx++] ?? new Date(startAt);
    const resolvedProductId =
      item.productId ||
      (item.productSlug ? slugToId.get(item.productSlug) : undefined) ||
      input.defaultProductId?.trim() ||
      null;

    const rowUrl = item.imageUrl ?? sharedImageUrl;
    const rowFile = !item.imageUrl ? sharedMediaFile : null;
    const rowMediaType: ChannelPostMediaType =
      item.mediaType ??
      (rowUrl
        ? inferMediaTypeFromUrlOrExt(rowUrl)
        : rowFile
          ? input.mediaType && input.mediaType !== "none"
            ? input.mediaType
            : inferMediaTypeFromUrlOrExt(input.mediaFileName || rowFile)
          : "none");

    return {
      id: crypto.randomUUID(),
      channelId: channel.id,
      productId: resolvedProductId,
      source: "bulk" as ChannelPostSource,
      contentHtml: item.contentHtml,
      imageUrl: rowFile ? null : rowUrl,
      mediaType: rowMediaType,
      mediaFilePath: rowFile,
      mediaFileName: rowFile ? input.mediaFileName?.slice(0, 120) ?? null : null,
      mediaMimeType: rowFile ? input.mediaMimeType?.slice(0, 120) ?? null : null,
      mediaSizeBytes: rowFile ? input.mediaSizeBytes ?? null : null,
      buttons: item.buttons ?? [],
      autoBuyButton: item.autoBuyButton ?? input.autoBuyButton ?? true,
      skipIfOutOfStock:
        item.skipIfOutOfStock ?? input.skipIfOutOfStock ?? true,
      disableWebPagePreview: input.disableWebPagePreview ?? true,
      disableNotification:
        item.disableNotification ?? input.disableNotification ?? false,
      pinMessage: item.pinMessage ?? false,
      status: "scheduled" as ChannelPostStatus,
      scheduledAt,
    };
  });

  await db.transaction(async (tx) => {
    for (let i = 0; i < rowsToInsert.length; i += BULK_INSERT_CHUNK_SIZE) {
      await tx
        .insert(telegramChannelPosts)
        .values(rowsToInsert.slice(i, i + BULK_INSERT_CHUNK_SIZE));
    }
  });

  return {
    importedCount: rowsToInsert.length,
    firstScheduledAt: rowsToInsert[0]?.scheduledAt.toISOString() ?? null,
    lastScheduledAt:
      rowsToInsert[rowsToInsert.length - 1]?.scheduledAt.toISOString() ?? null,
  };
}

export async function updateChannelPost(
  id: string,
  input: {
    contentHtml?: string;
    imageUrl?: string | null;
    mediaType?: ChannelPostMediaType;
    mediaFilePath?: string | null;
    mediaFileName?: string | null;
    mediaMimeType?: string | null;
    mediaSizeBytes?: number | null;
    productId?: string | null;
    buttons?: ChannelPostButton[];
    autoBuyButton?: boolean;
    skipIfOutOfStock?: boolean;
    disableWebPagePreview?: boolean;
    disableNotification?: boolean;
    pinMessage?: boolean;
    status?: ChannelPostStatus;
    scheduledAt?: Date;
  }
) {
  const [existing] = await db
    .select()
    .from(telegramChannelPosts)
    .where(eq(telegramChannelPosts.id, id))
    .limit(1);
  if (!existing) {
    throw new Error("Post not found");
  }

  const nextImage =
    input.imageUrl !== undefined
      ? input.imageUrl && isPublicHttpUrl(input.imageUrl)
        ? input.imageUrl.trim()
        : null
      : existing.imageUrl;

  const nextFilePath =
    input.mediaFilePath !== undefined
      ? input.mediaFilePath && isValidSafeMediaFilename(input.mediaFilePath)
        ? input.mediaFilePath
        : null
      : existing.mediaFilePath;

  const nextMediaType: ChannelPostMediaType =
    input.mediaType !== undefined
      ? input.mediaType
      : nextFilePath
        ? existing.mediaType !== "none"
          ? existing.mediaType
          : "photo"
        : nextImage
          ? inferMediaTypeFromUrlOrExt(nextImage)
          : "none";

  const [updated] = await db
    .update(telegramChannelPosts)
    .set({
      contentHtml:
        input.contentHtml !== undefined
          ? input.contentHtml.trim()
          : existing.contentHtml,
      imageUrl: nextFilePath ? null : nextImage,
      mediaType: nextMediaType,
      mediaFilePath: nextFilePath,
      mediaFileName:
        input.mediaFilePath !== undefined
          ? nextFilePath
            ? input.mediaFileName?.slice(0, 120) ?? null
            : null
          : existing.mediaFileName,
      mediaMimeType:
        input.mediaFilePath !== undefined
          ? nextFilePath
            ? input.mediaMimeType?.slice(0, 120) ?? null
            : null
          : existing.mediaMimeType,
      mediaSizeBytes:
        input.mediaFilePath !== undefined
          ? nextFilePath
            ? input.mediaSizeBytes ?? null
            : null
          : existing.mediaSizeBytes,
      productId:
        input.productId !== undefined
          ? input.productId?.trim() || null
          : existing.productId,
      buttons:
        input.buttons !== undefined
          ? input.buttons.filter((b) => b.text.trim() && isPublicHttpUrl(b.url))
          : existing.buttons,
      autoBuyButton: input.autoBuyButton ?? existing.autoBuyButton,
      skipIfOutOfStock: input.skipIfOutOfStock ?? existing.skipIfOutOfStock,
      disableWebPagePreview:
        input.disableWebPagePreview ?? existing.disableWebPagePreview,
      disableNotification:
        input.disableNotification ?? existing.disableNotification,
      pinMessage: input.pinMessage ?? existing.pinMessage,
      status: input.status ?? existing.status,
      scheduledAt: input.scheduledAt ?? existing.scheduledAt,
      updatedAt: new Date(),
    })
    .where(eq(telegramChannelPosts.id, id))
    .returning();

  return updated;
}

export async function deleteChannelPost(id: string) {
  const [deleted] = await db
    .delete(telegramChannelPosts)
    .where(eq(telegramChannelPosts.id, id))
    .returning({
      id: telegramChannelPosts.id,
      mediaFilePath: telegramChannelPosts.mediaFilePath,
    });
  if (deleted?.mediaFilePath) {
    await deleteChannelMediaIfUnused(deleted.mediaFilePath);
  }
  return Boolean(deleted);
}

export async function bulkDeleteChannelPosts(params: {
  channelId?: string;
  status?: ChannelPostStatus;
}) {
  const conditions = [];
  if (params.channelId && params.channelId !== "all") {
    conditions.push(eq(telegramChannelPosts.channelId, params.channelId));
  }
  if (params.status) {
    conditions.push(eq(telegramChannelPosts.status, params.status));
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const deleted = await db
    .delete(telegramChannelPosts)
    .where(whereClause)
    .returning({
      id: telegramChannelPosts.id,
      mediaFilePath: telegramChannelPosts.mediaFilePath,
    });

  const mediaFiles = Array.from(
    new Set(
      deleted
        .map((d) => d.mediaFilePath)
        .filter((f): f is string => Boolean(f))
    )
  );
  for (const file of mediaFiles) {
    await deleteChannelMediaIfUnused(file);
  }

  return deleted.length;
}

export async function retryFailedChannelPosts(channelId?: string) {
  const now = new Date();
  const conditions = [eq(telegramChannelPosts.status, "failed")];
  if (channelId && channelId !== "all") {
    conditions.push(eq(telegramChannelPosts.channelId, channelId));
  }
  const updated = await db
    .update(telegramChannelPosts)
    .set({
      status: "scheduled",
      scheduledAt: now,
      attempts: 0,
      lastError: null,
      updatedAt: now,
    })
    .where(and(...conditions))
    .returning({ id: telegramChannelPosts.id });
  return updated.length;
}

async function deliverSingleClaimedPost(
  post: typeof telegramChannelPosts.$inferSelect,
  channel: typeof telegramChannels.$inferSelect,
  options?: TelegramApiOptions & { now?: Date }
): Promise<{
  outcome: "sent" | "skipped_oos" | "retried" | "failed";
  error?: string;
}> {
  const now = options?.now ?? new Date();
  let linkedProduct: ProductWithStock | null = null;

  if (post.productId) {
    linkedProduct = await getProductByIdWithStock(post.productId);
    if (!linkedProduct) {
      await db
        .update(telegramChannelPosts)
        .set({
          status: "skipped_oos",
          lastError: "Linked product unavailable or inactive",
          updatedAt: now,
        })
        .where(eq(telegramChannelPosts.id, post.id));
      return { outcome: "skipped_oos" };
    }
    if (
      post.skipIfOutOfStock &&
      linkedProduct.availableStock !== null &&
      linkedProduct.availableStock <= 0
    ) {
      await db
        .update(telegramChannelPosts)
        .set({
          status: "skipped_oos",
          lastError: "Skipped automatically: product out of stock",
          updatedAt: now,
        })
        .where(eq(telegramChannelPosts.id, post.id));
      return { outcome: "skipped_oos" };
    }
  }

  const botConfig = await getTelegramBotConfig();
  const botHandle = getPublicTelegramBotHandle();
  const appUrl = getPublicAppUrl();
  const locale: BotLocale = channel.locale === "pt-BR" ? "pt-BR" : "en";

  const finalHtml = renderChannelPostContent({
    contentHtml: post.contentHtml,
    footerHtml:
      post.source === "spotlight" ? null : channel.defaultFooterHtml,
    product: linkedProduct,
    locale,
    botHandle,
    supportUsername: botConfig.supportUsername,
    appUrl,
  });

  const keyboard = buildPostInlineKeyboard({
    customButtons: post.buttons,
    autoBuyButton: post.autoBuyButton,
    product: linkedProduct,
    locale,
    botHandle,
  });

  const replyMarkup =
    keyboard.length > 0 ? { inline_keyboard: keyboard } : undefined;

  let sendRes: {
    ok: boolean;
    status?: number;
    result?: { message_id: number };
    error?: string;
    description?: string;
  };

  if (post.mediaFilePath && isValidSafeMediaFilename(post.mediaFilePath)) {
    const file = await readChannelMediaFile(post.mediaFilePath);
    if (!file) {
      await db
        .update(telegramChannelPosts)
        .set({
          status: "failed",
          lastError: "Attached media file missing on server",
          updatedAt: now,
        })
        .where(eq(telegramChannelPosts.id, post.id));
      return { outcome: "failed", error: "Attached media file missing on server" };
    }

    const effectiveMediaType: "photo" | "video" | "document" =
      post.mediaType === "video" || post.mediaType === "document"
        ? post.mediaType
        : post.mediaType === "photo"
          ? "photo"
          : inferMediaTypeFromUrlOrExt(post.mediaFileName || post.mediaFilePath);

    sendRes = await tgSendMediaBuffer(
      channel.chatId,
      effectiveMediaType,
      file.buffer,
      post.mediaFileName || post.mediaFilePath,
      post.mediaMimeType || file.mimeType,
      finalHtml,
      {
        disable_notification: post.disableNotification,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      },
      options
    );
  } else if (post.imageUrl && isPublicHttpUrl(post.imageUrl)) {
    const urlType =
      post.mediaType === "video" || post.mediaType === "document"
        ? post.mediaType
        : post.mediaType === "photo"
          ? "photo"
          : inferMediaTypeFromUrlOrExt(post.imageUrl);

    if (urlType === "video") {
      sendRes = await tgSendVideoUrl(
        channel.chatId,
        post.imageUrl,
        finalHtml,
        {
          disable_notification: post.disableNotification,
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        },
        options
      );
    } else if (urlType === "document") {
      sendRes = await tgSendDocumentUrl(
        channel.chatId,
        post.imageUrl,
        finalHtml,
        {
          disable_notification: post.disableNotification,
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        },
        options
      );
    } else {
      sendRes = await tgSendPhotoUrl(
        channel.chatId,
        post.imageUrl,
        finalHtml,
        {
          disable_notification: post.disableNotification,
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        },
        options
      );
    }
  } else {
    sendRes = await tgSendMessage(
      channel.chatId,
      finalHtml,
      {
        disable_web_page_preview: post.disableWebPagePreview,
        disable_notification: post.disableNotification,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      },
      options
    );
  }

  if (sendRes.ok && sendRes.result) {
    const messageId = sendRes.result.message_id;
    if (post.pinMessage && messageId) {
      await tgPinChatMessage(channel.chatId, messageId, true, options).catch(
        () => null
      );
    }

    await db
      .update(telegramChannelPosts)
      .set({
        status: "sent",
        sentAt: now,
        telegramMessageId: messageId ?? null,
        lastError: null,
        updatedAt: now,
      })
      .where(eq(telegramChannelPosts.id, post.id));

    await db
      .update(telegramChannels)
      .set({
        lastPostedAt: now,
        lastError: null,
        updatedAt: now,
      })
      .where(eq(telegramChannels.id, channel.id));

    return { outcome: "sent" };
  }

  const errorMsg = redactTelegramToken(
    sendRes.error ?? sendRes.description ?? "Telegram delivery failed"
  ).slice(0, 400);

  const statusCode = sendRes.status;
  const isTransient =
    statusCode === 429 || (statusCode !== undefined && statusCode >= 500) || !statusCode;

  if (isTransient && post.attempts < 3) {
    const retryDelayMs = Math.max(1, post.attempts) * 5 * 60_000;
    await db
      .update(telegramChannelPosts)
      .set({
        status: "scheduled",
        scheduledAt: new Date(now.getTime() + retryDelayMs),
        lastError: errorMsg,
        updatedAt: now,
      })
      .where(eq(telegramChannelPosts.id, post.id));

    return { outcome: "retried", error: errorMsg };
  }

  await db
    .update(telegramChannelPosts)
    .set({
      status: "failed",
      lastError: errorMsg,
      updatedAt: now,
    })
    .where(eq(telegramChannelPosts.id, post.id));

  await db
    .update(telegramChannels)
    .set({
      lastError: errorMsg,
      updatedAt: now,
    })
    .where(eq(telegramChannels.id, channel.id));

  return { outcome: "failed", error: errorMsg };
}

export async function processDueAutoSpotlights(
  options?: TelegramApiOptions & { now?: Date }
): Promise<{ sent: number; skipped: number; failed: number }> {
  const now = options?.now ?? new Date();
  const enabledSpotlightChannels = await db
    .select()
    .from(telegramChannels)
    .where(
      and(
        eq(telegramChannels.enabled, true),
        eq(telegramChannels.autoSpotlightEnabled, true)
      )
    );

  if (enabledSpotlightChannels.length === 0) {
    return { sent: 0, skipped: 0, failed: 0 };
  }

  const allProducts = await listProductsWithStock();
  const botHandle = getPublicTelegramBotHandle();
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const channel of enabledSpotlightChannels) {
    const intervalMs = Math.max(1, channel.spotlightIntervalHours) * 3_600_000;
    if (
      channel.lastSpotlightAt &&
      now.getTime() - channel.lastSpotlightAt.getTime() < intervalMs
    ) {
      skipped += 1;
      continue;
    }

    // Quiet window: skip if the channel just posted or has an upcoming scheduled post soon
    if (
      channel.lastPostedAt &&
      now.getTime() - channel.lastPostedAt.getTime() < SPOTLIGHT_QUIET_WINDOW_MS
    ) {
      skipped += 1;
      continue;
    }

    const soonWindowEnd = new Date(now.getTime() + SPOTLIGHT_QUIET_WINDOW_MS);
    const [upcomingPost] = await db
      .select({ id: telegramChannelPosts.id })
      .from(telegramChannelPosts)
      .where(
        and(
          eq(telegramChannelPosts.channelId, channel.id),
          eq(telegramChannelPosts.status, "scheduled"),
          lte(telegramChannelPosts.scheduledAt, soonWindowEnd)
        )
      )
      .limit(1);

    if (upcomingPost) {
      skipped += 1;
      continue;
    }

    const cooldownCutoff = new Date(
      now.getTime() - Math.max(1, channel.spotlightCooldownDays) * 86_400_000
    );
    const recentRows = await db
      .select({ productId: telegramChannelPosts.productId })
      .from(telegramChannelPosts)
      .where(
        and(
          eq(telegramChannelPosts.channelId, channel.id),
          eq(telegramChannelPosts.status, "sent"),
          gte(telegramChannelPosts.sentAt, cooldownCutoff)
        )
      );
    const recentProductIds = new Set(
      recentRows.map((r) => r.productId).filter((id): id is string => Boolean(id))
    );

    const eligible = allProducts
      .filter((p) => {
        if (!p.active) return false;
        if (p.availableStock !== null && p.availableStock <= 0) return false;
        if (channel.spotlightFeaturedOnly && !p.featured) return false;
        return !recentProductIds.has(p.id);
      })
      .sort((a, b) => {
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        return (b.availableStock ?? 0) - (a.availableStock ?? 0);
      });

    const chosen = eligible[0];
    if (!chosen) {
      skipped += 1;
      continue;
    }

    const locale: BotLocale = channel.locale === "pt-BR" ? "pt-BR" : "en";
    const built = buildSpotlightPost({
      product: chosen,
      locale,
      botHandle,
      footerHtml: channel.defaultFooterHtml,
    });

    const [created] = await db
      .insert(telegramChannelPosts)
      .values({
        id: crypto.randomUUID(),
        channelId: channel.id,
        productId: chosen.id,
        source: "spotlight",
        contentHtml: built.contentHtml,
        imageUrl: null,
        buttons: built.buttons,
        autoBuyButton: false,
        skipIfOutOfStock: true,
        disableWebPagePreview: true,
        disableNotification: false,
        pinMessage: false,
        status: "processing",
        scheduledAt: now,
        attempts: 1,
      })
      .returning();

    const result = await deliverSingleClaimedPost(created, channel, {
      ...options,
      now,
    });

    if (result.outcome === "sent") {
      await db
        .update(telegramChannels)
        .set({ lastSpotlightAt: now, updatedAt: now })
        .where(eq(telegramChannels.id, channel.id));
      sent += 1;
    } else if (result.outcome === "failed") {
      failed += 1;
    } else {
      skipped += 1;
    }
  }

  return { sent, skipped, failed };
}

export async function processDueChannelPosts(
  options?: TelegramApiOptions & { limit?: number; now?: Date }
): Promise<{
  claimed: number;
  sent: number;
  skippedOos: number;
  retried: number;
  failed: number;
  spotlightsSent: number;
}> {
  const now = options?.now ?? new Date();
  const limit = Math.max(1, Math.min(20, options?.limit ?? 15));
  const staleCutoff = new Date(now.getTime() - STUCK_PROCESSING_MS);

  // Recover stale processing locks before claiming new due posts
  await db
    .update(telegramChannelPosts)
    .set({ status: "scheduled", updatedAt: now })
    .where(
      and(
        eq(telegramChannelPosts.status, "processing"),
        lte(telegramChannelPosts.updatedAt, staleCutoff)
      )
    );

  // Short DB transaction claims due rows with SKIP LOCKED; HTTP calls run strictly post-commit
  const claimedIds = await db.transaction(async (tx) => {
    const picked = await tx.execute<{ id: string }>(sql`
      SELECT p.id
      FROM telegram_channel_posts p
      INNER JOIN telegram_channels c ON c.id = p.channel_id
      WHERE p.status = 'scheduled'
        AND p.scheduled_at <= ${now}
        AND c.enabled = true
      ORDER BY p.scheduled_at ASC
      LIMIT ${limit}
      FOR UPDATE OF p SKIP LOCKED
    `);

    const ids = picked.rows.map((r) => r.id);
    if (ids.length === 0) return [];

    await tx
      .update(telegramChannelPosts)
      .set({
        status: "processing",
        attempts: sql`${telegramChannelPosts.attempts} + 1`,
        updatedAt: now,
      })
      .where(inArray(telegramChannelPosts.id, ids));

    return ids;
  });

  let sent = 0;
  let skippedOos = 0;
  let retried = 0;
  let failed = 0;

  if (claimedIds.length > 0) {
    const claimedRows = await db
      .select({
        post: telegramChannelPosts,
        channel: telegramChannels,
      })
      .from(telegramChannelPosts)
      .innerJoin(
        telegramChannels,
        eq(telegramChannelPosts.channelId, telegramChannels.id)
      )
      .where(inArray(telegramChannelPosts.id, claimedIds))
      .orderBy(asc(telegramChannelPosts.scheduledAt));

    for (let i = 0; i < claimedRows.length; i++) {
      if (i > 0 && !options?.fetchImpl) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const { post, channel } = claimedRows[i];
      const res = await deliverSingleClaimedPost(post, channel, {
        ...options,
        now,
      });
      if (res.outcome === "sent") sent += 1;
      else if (res.outcome === "skipped_oos") skippedOos += 1;
      else if (res.outcome === "retried") retried += 1;
      else failed += 1;
    }
  }

  const spotlightResult = await processDueAutoSpotlights({ ...options, now });

  return {
    claimed: claimedIds.length,
    sent,
    skippedOos,
    retried,
    failed: failed + spotlightResult.failed,
    spotlightsSent: spotlightResult.sent,
  };
}

export async function sendChannelPostNow(
  postId: string,
  options?: TelegramApiOptions
) {
  const now = new Date();
  const claimed = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(telegramChannelPosts)
      .set({
        status: "processing",
        attempts: sql`${telegramChannelPosts.attempts} + 1`,
        updatedAt: now,
      })
      .where(
        and(
          eq(telegramChannelPosts.id, postId),
          or(
            eq(telegramChannelPosts.status, "draft"),
            eq(telegramChannelPosts.status, "scheduled"),
            eq(telegramChannelPosts.status, "failed"),
            eq(telegramChannelPosts.status, "skipped_oos")
          )
        )
      )
      .returning();

    if (!updated) return null;
    const [channel] = await tx
      .select()
      .from(telegramChannels)
      .where(eq(telegramChannels.id, updated.channelId))
      .limit(1);

    return channel ? { post: updated, channel } : null;
  });

  if (!claimed) {
    throw new Error("Post not found or already sent/processing");
  }

  return deliverSingleClaimedPost(claimed.post, claimed.channel, {
    ...options,
    now,
  });
}

export async function postSpotlightNow(
  channelId: string,
  options?: TelegramApiOptions & { productId?: string | null }
) {
  const now = new Date();
  const [channel] = await db
    .select()
    .from(telegramChannels)
    .where(eq(telegramChannels.id, channelId))
    .limit(1);
  if (!channel) {
    throw new Error("Channel not found");
  }

  let chosen: ProductWithStock | null = null;
  if (options?.productId) {
    chosen = await getProductByIdWithStock(options.productId);
  } else {
    const all = await listProductsWithStock();
    const cooldownCutoff = new Date(
      now.getTime() - Math.max(1, channel.spotlightCooldownDays) * 86_400_000
    );
    const recentRows = await db
      .select({ productId: telegramChannelPosts.productId })
      .from(telegramChannelPosts)
      .where(
        and(
          eq(telegramChannelPosts.channelId, channel.id),
          eq(telegramChannelPosts.status, "sent"),
          gte(telegramChannelPosts.sentAt, cooldownCutoff)
        )
      );
    const recentIds = new Set(
      recentRows.map((r) => r.productId).filter((id): id is string => Boolean(id))
    );

    const eligible = all
      .filter((p) => {
        if (!p.active) return false;
        if (p.availableStock !== null && p.availableStock <= 0) return false;
        if (channel.spotlightFeaturedOnly && !p.featured) return false;
        return !recentIds.has(p.id);
      })
      .sort((a, b) => {
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        return (b.availableStock ?? 0) - (a.availableStock ?? 0);
      });

    // Fall back to any active in-stock item if all products were within cooldown
    chosen =
      eligible[0] ??
      all.find(
        (p) => p.active && (p.availableStock === null || p.availableStock > 0)
      ) ??
      null;
  }

  if (!chosen) {
    throw new Error("No active in-stock product found for spotlight");
  }

  const locale: BotLocale = channel.locale === "pt-BR" ? "pt-BR" : "en";
  const built = buildSpotlightPost({
    product: chosen,
    locale,
    botHandle: getPublicTelegramBotHandle(),
    footerHtml: channel.defaultFooterHtml,
  });

  const [created] = await db
    .insert(telegramChannelPosts)
    .values({
      id: crypto.randomUUID(),
      channelId: channel.id,
      productId: chosen.id,
      source: "spotlight",
      contentHtml: built.contentHtml,
      imageUrl: null,
      buttons: built.buttons,
      autoBuyButton: false,
      skipIfOutOfStock: true,
      disableWebPagePreview: true,
      disableNotification: false,
      pinMessage: false,
      status: "processing",
      scheduledAt: now,
      attempts: 1,
    })
    .returning();

  const res = await deliverSingleClaimedPost(created, channel, {
    ...options,
    now,
  });

  if (res.outcome === "sent") {
    await db
      .update(telegramChannels)
      .set({ lastSpotlightAt: now, updatedAt: now })
      .where(eq(telegramChannels.id, channel.id));
  }

  return {
    ...res,
    productTitle: chosen.titleEn,
  };
}

export async function sendChannelTestPost(
  channelId: string,
  options?: TelegramApiOptions
) {
  const [channel] = await db
    .select()
    .from(telegramChannels)
    .where(eq(telegramChannels.id, channelId))
    .limit(1);
  if (!channel) {
    throw new Error("Channel not found");
  }

  const chatRes = await tgGetChat(channel.chatId, options);
  if (!chatRes.ok) {
    const err = redactTelegramToken(
      chatRes.error ?? chatRes.description ?? "Cannot access channel"
    );
    await db
      .update(telegramChannels)
      .set({ lastError: err, updatedAt: new Date() })
      .where(eq(telegramChannels.id, channel.id));
    return { ok: false, error: err };
  }

  const botHandle = getPublicTelegramBotHandle();
  const isPt = channel.locale === "pt-BR";
  const text = isPt
    ? `✅ <b>Canal conectado ao GrenShop</b>\n\nEste canal (<b>${escapeTelegramHtml(channel.name)}</b>) está pronto para receber postagens agendadas e destaques via @${escapeTelegramHtml(botHandle)}.`
    : `✅ <b>Channel Connected to GrenShop</b>\n\nThis channel (<b>${escapeTelegramHtml(channel.name)}</b>) is ready for scheduled posts and product spotlights via @${escapeTelegramHtml(botHandle)}.`;

  const sendRes = await tgSendMessage(
    channel.chatId,
    text,
    { disable_web_page_preview: true },
    options
  );
  if (!sendRes.ok) {
    const err = redactTelegramToken(
      sendRes.error ?? sendRes.description ?? "Failed to send test message"
    );
    await db
      .update(telegramChannels)
      .set({ lastError: err, updatedAt: new Date() })
      .where(eq(telegramChannels.id, channel.id));
    return { ok: false, error: err };
  }

  await db
    .update(telegramChannels)
    .set({ lastError: null, updatedAt: new Date() })
    .where(eq(telegramChannels.id, channel.id));

  return {
    ok: true,
    chatTitle: chatRes.result?.title ?? channel.name,
    messageId: sendRes.result?.message_id ?? null,
  };
}
