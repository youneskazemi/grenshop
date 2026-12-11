import crypto from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  productRestockSubscriptions,
  products,
  telegramBotSessions,
} from "@/db/schema";
import { formatPriceUsdt } from "@/lib/format";
import { cleanProductTitle } from "@/lib/product-catalog-meta";
import {
  type InlineKeyboardButton,
  type TelegramApiOptions,
  tgSendMessage,
} from "@/lib/telegram/api";
import { getTelegramBotConfig } from "@/lib/telegram/config";
import { type BotLocale, normalizeBotLocale } from "@/lib/telegram/i18n";
import {
  escapeTelegramHtml,
  isTelegramBotConfigured,
} from "@/lib/telegram/notify";

interface StockAlertCopy {
  backInStockHeader: string;
  backInStockDmHeader: string;
  newProductHeader: string;
  stockAddedHeader: string;
  addedLabel: string;
  currentStockLabel: string;
  availableText: string;
  priceLabel: string;
  buyNow: string;
  viewBtn: string;
  viewProductBtn: string;
  muteAlerts: string;
  browseShop: string;
  digestHeader: (n: number) => string;
  moreItems: (n: number) => string;
  newWord: string;
  leftWord: string;
  openWord: string;
  announcementHeader: (isPreview: boolean) => string;
}

const STOCK_ALERT_COPY: Record<BotLocale, StockAlertCopy> = {
  en: {
    backInStockHeader: "🔥 <b>Back in Stock!</b>",
    backInStockDmHeader: "🔔 <b>Back in Stock Alert!</b>",
    newProductHeader: "🆕 <b>New Product Available!</b>",
    stockAddedHeader: "📦 <b>Stock Added</b>",
    addedLabel: "Added",
    currentStockLabel: "Current stock",
    availableText: "Available",
    priceLabel: "Price",
    buyNow: "🛒 Buy Now",
    viewBtn: "🔎 View",
    viewProductBtn: "🔎 View Product",
    muteAlerts: "🔕 Mute Alerts",
    browseShop: "🛍 Browse Shop",
    digestHeader: (n) => `📢 <b>Catalog Stock Update (${n} items)</b>`,
    moreItems: (n) => `<i>...and ${n} more item(s).</i>`,
    newWord: "New",
    leftWord: "left",
    openWord: "Open",
    announcementHeader: (p) => `📣 <b>GrenShop Announcement${p ? " (Preview)" : ""}</b>`,
  },
  "pt-BR": {
    backInStockHeader: "🔥 <b>De Volta ao Estoque!</b>",
    backInStockDmHeader: "🔔 <b>Produto Disponivel Novamente!</b>",
    newProductHeader: "🆕 <b>Novo Produto Disponivel!</b>",
    stockAddedHeader: "📦 <b>Estoque Adicionado</b>",
    addedLabel: "Adicionado",
    currentStockLabel: "Estoque atual",
    availableText: "Disponivel",
    priceLabel: "Preco",
    buyNow: "🛒 Comprar Agora",
    viewBtn: "🔎 Ver",
    viewProductBtn: "🔎 Ver Produto",
    muteAlerts: "🔕 Silenciar Alertas",
    browseShop: "🛍 Explorar Loja",
    digestHeader: (n) => `📢 <b>Atualizacao de Estoque (${n} itens)</b>`,
    moreItems: (n) => `<i>...e mais ${n} item(ns).</i>`,
    newWord: "Novo",
    leftWord: "rest.",
    openWord: "Disp.",
    announcementHeader: (p) => `📣 <b>Comunicado GrenShop${p ? " (Previa)" : ""}</b>`,
  },
  vi: {
    backInStockHeader: "🔥 <b>Đã có hàng lại!</b>",
    backInStockDmHeader: "🔔 <b>Thông báo có hàng lại!</b>",
    newProductHeader: "🆕 <b>Sản phẩm mới!</b>",
    stockAddedHeader: "📦 <b>Đã bổ sung kho</b>",
    addedLabel: "Đã thêm",
    currentStockLabel: "Tồn kho hiện tại",
    availableText: "Sẵn hàng",
    priceLabel: "Giá",
    buyNow: "🛒 Mua ngay",
    viewBtn: "🔎 Xem",
    viewProductBtn: "🔎 Xem sản phẩm",
    muteAlerts: "🔕 Tắt thông báo",
    browseShop: "🛍 Xem cửa hàng",
    digestHeader: (n) => `📢 <b>Cập nhật kho hàng (${n} sản phẩm)</b>`,
    moreItems: (n) => `<i>...và ${n} sản phẩm khác.</i>`,
    newWord: "Mới",
    leftWord: "còn",
    openWord: "Sẵn",
    announcementHeader: (p) => `📣 <b>Thông báo GrenShop${p ? " (Xem trước)" : ""}</b>`,
  },
  zh: {
    backInStockHeader: "🔥 <b>补货上架！</b>",
    backInStockDmHeader: "🔔 <b>到货提醒！</b>",
    newProductHeader: "🆕 <b>新品上线！</b>",
    stockAddedHeader: "📦 <b>库存已补充</b>",
    addedLabel: "新增",
    currentStockLabel: "当前库存",
    availableText: "现货",
    priceLabel: "价格",
    buyNow: "🛒 立即购买",
    viewBtn: "🔎 查看",
    viewProductBtn: "🔎 查看商品",
    muteAlerts: "🔕 静音提醒",
    browseShop: "🛍 浏览商店",
    digestHeader: (n) => `📢 <b>目录库存更新 (${n} 件商品)</b>`,
    moreItems: (n) => `<i>...另有 ${n} 件商品。</i>`,
    newWord: "新品",
    leftWord: "余",
    openWord: "现货",
    announcementHeader: (p) => `📣 <b>GrenShop 公告${p ? " (预览)" : ""}</b>`,
  },
  ru: {
    backInStockHeader: "🔥 <b>Снова в наличии!</b>",
    backInStockDmHeader: "🔔 <b>Товар снова в наличии!</b>",
    newProductHeader: "🆕 <b>Новый товар!</b>",
    stockAddedHeader: "📦 <b>Пополнение склада</b>",
    addedLabel: "Добавлено",
    currentStockLabel: "Текущий остаток",
    availableText: "В наличии",
    priceLabel: "Цена",
    buyNow: "🛒 Купить сейчас",
    viewBtn: "🔎 Открыть",
    viewProductBtn: "🔎 К товару",
    muteAlerts: "🔕 Откл. оповещения",
    browseShop: "🛍 В магазин",
    digestHeader: (n) => `📢 <b>Обновление каталога (${n} поз.)</b>`,
    moreItems: (n) => `<i>...и ещё ${n} товар(ов).</i>`,
    newWord: "Новинка",
    leftWord: "ост.",
    openWord: "Доступно",
    announcementHeader: (p) => `📣 <b>Объявление GrenShop${p ? " (Превью)" : ""}</b>`,
  },
  ko: {
    backInStockHeader: "🔥 <b>재입고 알림!</b>",
    backInStockDmHeader: "🔔 <b>재입고 알림!</b>",
    newProductHeader: "🆕 <b>신상품 등록!</b>",
    stockAddedHeader: "📦 <b>재고 추가됨</b>",
    addedLabel: "추가 수량",
    currentStockLabel: "현재 재고",
    availableText: "이용 가능",
    priceLabel: "가격",
    buyNow: "🛒 바로 구매",
    viewBtn: "🔎 보기",
    viewProductBtn: "🔎 상품 보기",
    muteAlerts: "🔕 알림 끄기",
    browseShop: "🛍 상점 보기",
    digestHeader: (n) => `📢 <b>카탈로그 재고 업데이트 (${n}개)</b>`,
    moreItems: (n) => `<i>...외 ${n}개 상품.</i>`,
    newWord: "신규",
    leftWord: "남음",
    openWord: "가능",
    announcementHeader: (p) => `📣 <b>GrenShop 공지${p ? " (미리보기)" : ""}</b>`,
  },
  fa: {
    backInStockHeader: "🔥 <b>دوباره موجود شد!</b>",
    backInStockDmHeader: "🔔 <b>اعلان موجود شدن محصول!</b>",
    newProductHeader: "🆕 <b>محصول جدید اضافه شد!</b>",
    stockAddedHeader: "📦 <b>افزایش موجودی</b>",
    addedLabel: "اضافه شده",
    currentStockLabel: "موجودی فعلی",
    availableText: "موجود",
    priceLabel: "قیمت",
    buyNow: "🛒 خرید فوری",
    viewBtn: "🔎 مشاهده",
    viewProductBtn: "🔎 مشاهده محصول",
    muteAlerts: "🔕 بی‌صدا کردن اعلان‌ها",
    browseShop: "🛍 مشاهده فروشگاه",
    digestHeader: (n) => `📢 <b>به‌روزرسانی موجودی (${n} محصول)</b>`,
    moreItems: (n) => `<i>...و ${n} محصول دیگر.</i>`,
    newWord: "جدید",
    leftWord: "عدد",
    openWord: "موجود",
    announcementHeader: (p) => `📣 <b>اطلاعیه GrenShop${p ? " (پیش‌نمایش)" : ""}</b>`,
  },
  hi: {
    backInStockHeader: "🔥 <b>फिर से स्टॉक में!</b>",
    backInStockDmHeader: "🔔 <b>बैक इन स्टॉक अलर्ट!</b>",
    newProductHeader: "🆕 <b>नया उत्पाद उपलब्ध!</b>",
    stockAddedHeader: "📦 <b>स्टॉक जोड़ा गया</b>",
    addedLabel: "जोड़ा गया",
    currentStockLabel: "वर्तमान स्टॉक",
    availableText: "उपलब्ध",
    priceLabel: "कीमत",
    buyNow: "🛒 अभी खरीदें",
    viewBtn: "🔎 देखें",
    viewProductBtn: "🔎 उत्पाद देखें",
    muteAlerts: "🔕 अलर्ट बंद करें",
    browseShop: "🛍 दुकान देखें",
    digestHeader: (n) => `📢 <b>कैटलॉग स्टॉक अपडेट (${n} आइटम)</b>`,
    moreItems: (n) => `<i>...और ${n} अन्य आइटम।</i>`,
    newWord: "नया",
    leftWord: "शेष",
    openWord: "उपलब्ध",
    announcementHeader: (p) => `📣 <b>GrenShop सूचना${p ? " (पूर्वावलोकन)" : ""}</b>`,
  },
};

export const DEFAULT_STOCK_ALERTS_MIN_ADDED = 1;
export const DEFAULT_STOCK_ALERTS_COOLDOWN_MINUTES = 10;

export type StockAlertEventKind = "restocked" | "back_in_stock" | "new_product";

export interface StockAlertEvent {
  kind: StockAlertEventKind;
  productId: string;
  slug: string;
  titleEn: string;
  titlePt: string;
  priceCents: number;
  added: number | null;
  currentStock: number | null;
}

export interface StockSnapshotRow {
  id: string;
  active: boolean;
  stock: number | null;
}

export interface StockAlertSettings {
  enabled: boolean;
  minAdded: number;
  cooldownMinutes: number;
}

export function resolveStockAlertSettings(
  config?: {
    stockAlertsEnabled?: boolean | null;
    stockAlertsMinAdded?: number | null;
    stockAlertsCooldownMinutes?: number | null;
  } | null
): StockAlertSettings {
  return {
    enabled: config?.stockAlertsEnabled ?? true,
    minAdded: Math.max(
      1,
      config?.stockAlertsMinAdded ?? DEFAULT_STOCK_ALERTS_MIN_ADDED
    ),
    cooldownMinutes: Math.max(
      0,
      config?.stockAlertsCooldownMinutes ?? DEFAULT_STOCK_ALERTS_COOLDOWN_MINUTES
    ),
  };
}

export function computeStockDiffEvents(
  beforeMap: Map<string, StockSnapshotRow>,
  afterRows: Array<{
    id: string;
    slug: string;
    titleEn: string;
    titlePt: string;
    priceCents: number;
    active: boolean;
    stock: number | null;
  }>
): StockAlertEvent[] {
  const events: StockAlertEvent[] = [];

  for (const after of afterRows) {
    if (!after.active) continue;
    const before = beforeMap.get(after.id);

    if (!before || !before.active) {
      if (after.stock === null || after.stock > 0) {
        events.push({
          kind: "new_product",
          productId: after.id,
          slug: after.slug,
          titleEn: after.titleEn,
          titlePt: after.titlePt,
          priceCents: after.priceCents,
          added: after.stock,
          currentStock: after.stock,
        });
      }
      continue;
    }

    if (
      before.stock !== null &&
      after.stock !== null &&
      after.stock > before.stock
    ) {
      const added = after.stock - before.stock;
      events.push({
        kind: before.stock <= 0 ? "back_in_stock" : "restocked",
        productId: after.id,
        slug: after.slug,
        titleEn: after.titleEn,
        titlePt: after.titlePt,
        priceCents: after.priceCents,
        added,
        currentStock: after.stock,
      });
    }
  }

  return events;
}

export function formatBotStockAlert(
  event: StockAlertEvent,
  locale: BotLocale = "en"
): {
  text: string;
  buttons: InlineKeyboardButton[][];
} {
  const isPt = locale === "pt-BR";
  const c = STOCK_ALERT_COPY[locale] ?? STOCK_ALERT_COPY.en;
  const rawTitle = isPt ? event.titlePt || event.titleEn : event.titleEn;
  const title = cleanProductTitle(rawTitle);
  const priceText = formatPriceUsdt(event.priceCents);

  const header =
    event.kind === "back_in_stock"
      ? c.backInStockHeader
      : event.kind === "new_product"
        ? c.newProductHeader
        : c.stockAddedHeader;

  const lines = [
    header,
    `<b>${escapeTelegramHtml(title)}</b>`,
    ...(event.added !== null && event.kind !== "new_product"
      ? [`➕ ${c.addedLabel}: <b>${event.added}</b>`]
      : []),
    `📦 ${c.currentStockLabel}: <b>${event.currentStock !== null ? event.currentStock : c.availableText}</b>`,
    `💰 ${c.priceLabel}: <b>${escapeTelegramHtml(priceText)}</b>`,
  ];

  const buttons: InlineKeyboardButton[][] = [
    [
      {
        text: c.buyNow,
        callback_data: `b:${event.productId}`,
      },
      {
        text: c.viewBtn,
        callback_data: `p:${event.productId}`,
      },
    ],
    [
      {
        text: c.muteAlerts,
        callback_data: "sa:off",
      },
    ],
  ];

  return {
    text: lines.join("\n"),
    buttons,
  };
}

export function formatBotDigestAlert(
  events: StockAlertEvent[],
  locale: BotLocale = "en"
): {
  text: string;
  buttons: InlineKeyboardButton[][];
} {
  const isPt = locale === "pt-BR";
  const c = STOCK_ALERT_COPY[locale] ?? STOCK_ALERT_COPY.en;
  const shown = events.slice(0, 12);
  const remaining = events.length - shown.length;

  const lines: string[] = [c.digestHeader(events.length), ""];

  for (const e of shown) {
    const rawTitle = isPt ? e.titlePt || e.titleEn : e.titleEn;
    const title = cleanProductTitle(rawTitle);
    const shortTitle = title.length > 48 ? `${title.slice(0, 45)}...` : title;
    const price = formatPriceUsdt(e.priceCents);
    const delta =
      e.added !== null && e.kind !== "new_product" ? `+${e.added}` : c.newWord;
    const stock =
      e.currentStock !== null
        ? `${e.currentStock} ${c.leftWord}`
        : c.openWord;
    lines.push(
      `• <b>${escapeTelegramHtml(shortTitle)}</b> — ${delta} (${stock}) · <b>${escapeTelegramHtml(price)}</b>`
    );
  }

  if (remaining > 0) {
    lines.push("");
    lines.push(c.moreItems(remaining));
  }

  const buttons: InlineKeyboardButton[][] = [
    [
      {
        text: c.browseShop,
        callback_data: "m:shop",
      },
      {
        text: c.muteAlerts,
        callback_data: "sa:off",
      },
    ],
  ];

  return {
    text: lines.join("\n"),
    buttons,
  };
}

export function formatUserBackInStockDm(
  event: StockAlertEvent,
  locale: BotLocale
): {
  text: string;
  buttons: InlineKeyboardButton[][];
} {
  const isPt = locale === "pt-BR";
  const c = STOCK_ALERT_COPY[locale] ?? STOCK_ALERT_COPY.en;
  const rawTitle = isPt ? event.titlePt || event.titleEn : event.titleEn;
  const title = cleanProductTitle(rawTitle);
  const priceText = formatPriceUsdt(event.priceCents);

  const lines = [
    c.backInStockDmHeader,
    ``,
    `📦 <b>${escapeTelegramHtml(title)}</b>`,
    `📦 ${c.currentStockLabel}: <b>${event.currentStock !== null ? event.currentStock : c.availableText}</b>`,
    `💰 ${c.priceLabel}: <b>${escapeTelegramHtml(priceText)}</b>`,
  ];

  const buttons: InlineKeyboardButton[][] = [
    [
      {
        text: c.buyNow,
        callback_data: `b:${event.productId}`,
      },
      {
        text: c.viewProductBtn,
        callback_data: `p:${event.productId}`,
      },
    ],
  ];

  return {
    text: lines.join("\n"),
    buttons,
  };
}

export async function isSubscribedToRestock(
  telegramId: string,
  productId: string
): Promise<boolean> {
  const [row] = await db
    .select({ id: productRestockSubscriptions.id })
    .from(productRestockSubscriptions)
    .where(
      and(
        eq(productRestockSubscriptions.telegramId, telegramId),
        eq(productRestockSubscriptions.productId, productId)
      )
    )
    .limit(1);
  return Boolean(row);
}

export async function subscribeToRestock(
  telegramId: string,
  productId: string,
  locale: BotLocale
): Promise<void> {
  const [existing] = await db
    .select({ id: productRestockSubscriptions.id })
    .from(productRestockSubscriptions)
    .where(
      and(
        eq(productRestockSubscriptions.telegramId, telegramId),
        eq(productRestockSubscriptions.productId, productId)
      )
    )
    .limit(1);

  if (existing) {
    await db
      .update(productRestockSubscriptions)
      .set({ locale })
      .where(eq(productRestockSubscriptions.id, existing.id));
    return;
  }

  await db.insert(productRestockSubscriptions).values({
    id: crypto.randomUUID(),
    productId,
    telegramId,
    locale,
  });
}

export async function unsubscribeFromRestock(
  telegramId: string,
  productId: string
): Promise<void> {
  await db
    .delete(productRestockSubscriptions)
    .where(
      and(
        eq(productRestockSubscriptions.telegramId, telegramId),
        eq(productRestockSubscriptions.productId, productId)
      )
    );
}

export async function countPendingRestockSubscriptions(): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(productRestockSubscriptions);
  return row?.count ?? 0;
}

export async function setUserStockAlertsOptIn(
  telegramId: string,
  enabled: boolean
): Promise<void> {
  await db
    .update(telegramBotSessions)
    .set({ stockAlertsOptIn: enabled, updatedAt: new Date() })
    .where(eq(telegramBotSessions.telegramId, telegramId));
}

export async function countTotalBotUsers(): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(telegramBotSessions);
  return row?.count ?? 0;
}

export async function countActiveBotAlertSubscribers(): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(telegramBotSessions)
    .where(eq(telegramBotSessions.stockAlertsOptIn, true));
  return row?.count ?? 0;
}

function isBlockedDeliveryError(res: {
  status?: number;
  description?: string;
  error?: string;
}): boolean {
  if (res.status === 403) return true;
  const text = `${res.description ?? ""} ${res.error ?? ""}`;
  return /blocked|deactivated|chat not found/i.test(text);
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function dispatchStockAlertEvents(
  events: StockAlertEvent[],
  opts?: TelegramApiOptions
): Promise<{
  botSent: number;
  dmSent: number;
  blockedMuted: number;
  skippedCooldown: number;
  skippedThreshold: number;
}> {
  if (events.length === 0 || !isTelegramBotConfigured()) {
    return {
      botSent: 0,
      dmSent: 0,
      blockedMuted: 0,
      skippedCooldown: 0,
      skippedThreshold: 0,
    };
  }

  const cfg = await getTelegramBotConfig();
  if (!cfg.stockAlertsEnabled) {
    return {
      botSent: 0,
      dmSent: 0,
      blockedMuted: 0,
      skippedCooldown: 0,
      skippedThreshold: 0,
    };
  }

  let dmSent = 0;
  let botSent = 0;
  let blockedMuted = 0;
  let skippedCooldown = 0;
  let skippedThreshold = 0;
  const notifiedPairs = new Set<string>();

  // 1. Per-product "Notify Me" DMs for users who explicitly subscribed on sold-out items
  const availableEvents = events.filter(
    (e) => e.currentStock === null || e.currentStock > 0
  );
  if (availableEvents.length > 0) {
    const eventByProductId = new Map(
      availableEvents.map((e) => [e.productId, e])
    );
    const productIds = Array.from(eventByProductId.keys());
    const subs = await db
      .select()
      .from(productRestockSubscriptions)
      .where(inArray(productRestockSubscriptions.productId, productIds));

    const clearSubIds: string[] = [];
    for (const sub of subs) {
      const ev = eventByProductId.get(sub.productId);
      if (!ev) continue;
      const msg = formatUserBackInStockDm(
        ev,
        normalizeBotLocale(sub.locale)
      );
      const res = await tgSendMessage(
        sub.telegramId,
        msg.text,
        { reply_markup: { inline_keyboard: msg.buttons } },
        opts
      );
      if (res.ok) {
        dmSent++;
        clearSubIds.push(sub.id);
        notifiedPairs.add(`${sub.telegramId}:${ev.productId}`);
      } else if (isBlockedDeliveryError(res)) {
        clearSubIds.push(sub.id);
      }
    }

    if (clearSubIds.length > 0) {
      await db
        .delete(productRestockSubscriptions)
        .where(inArray(productRestockSubscriptions.id, clearSubIds));
    }
  }

  // 2. Direct in-bot broadcast to all opted-in bot users
  const productIds = Array.from(new Set(events.map((e) => e.productId)));
  const timestampRows = await db
    .select({
      id: products.id,
      lastStockAlertAt: products.lastStockAlertAt,
    })
    .from(products)
    .where(inArray(products.id, productIds));

  const lastAlertMap = new Map(
    timestampRows.map((r) => [r.id, r.lastStockAlertAt])
  );
  const nowMs = Date.now();
  const cooldownMs = cfg.stockAlertsCooldownMinutes * 60_000;

  const eligible: StockAlertEvent[] = [];
  for (const ev of events) {
    if (ev.kind === "restocked" && !cfg.stockAlertsNotifyRestock) continue;
    if (ev.kind === "back_in_stock" && !cfg.stockAlertsNotifyBackInStock)
      continue;
    if (ev.kind === "new_product" && !cfg.stockAlertsNotifyNewProduct) continue;

    if (ev.kind === "restocked") {
      if ((ev.added ?? 0) < cfg.stockAlertsMinAdded) {
        skippedThreshold++;
        continue;
      }
      const lastAt = lastAlertMap.get(ev.productId);
      if (lastAt && cooldownMs > 0 && nowMs - lastAt.getTime() < cooldownMs) {
        skippedCooldown++;
        continue;
      }
    }
    eligible.push(ev);
  }

  if (eligible.length > 0) {
    const recipients = await db
      .select({
        telegramId: telegramBotSessions.telegramId,
        locale: telegramBotSessions.locale,
      })
      .from(telegramBotSessions)
      .where(eq(telegramBotSessions.stockAlertsOptIn, true));

    const blockedIds: string[] = [];
    const alertedProductIds = new Set<string>();
    const paceBroadcast = !opts?.fetchImpl && recipients.length > 20;

    for (const recipient of recipients) {
      const locale = normalizeBotLocale(recipient.locale);
      const remaining = eligible.filter(
        (ev) => !notifiedPairs.has(`${recipient.telegramId}:${ev.productId}`)
      );
      if (remaining.length === 0) continue;

      if (remaining.length <= cfg.stockAlertsDigestThreshold) {
        for (const ev of remaining) {
          const msg = formatBotStockAlert(ev, locale);
          const res = await tgSendMessage(
            recipient.telegramId,
            msg.text,
            { reply_markup: { inline_keyboard: msg.buttons } },
            opts
          );
          if (res.ok) {
            botSent++;
            alertedProductIds.add(ev.productId);
          } else if (isBlockedDeliveryError(res)) {
            blockedIds.push(recipient.telegramId);
            break;
          }
          if (paceBroadcast) await sleep(35);
        }
      } else {
        const digest = formatBotDigestAlert(remaining, locale);
        const res = await tgSendMessage(
          recipient.telegramId,
          digest.text,
          { reply_markup: { inline_keyboard: digest.buttons } },
          opts
        );
        if (res.ok) {
          botSent++;
          for (const ev of remaining) alertedProductIds.add(ev.productId);
        } else if (isBlockedDeliveryError(res)) {
          blockedIds.push(recipient.telegramId);
        }
        if (paceBroadcast) await sleep(35);
      }
    }

    if (blockedIds.length > 0) {
      blockedMuted = blockedIds.length;
      await db
        .update(telegramBotSessions)
        .set({ stockAlertsOptIn: false, updatedAt: new Date() })
        .where(inArray(telegramBotSessions.telegramId, blockedIds));
    }

    if (alertedProductIds.size > 0) {
      await db
        .update(products)
        .set({ lastStockAlertAt: new Date() })
        .where(inArray(products.id, Array.from(alertedProductIds)));
    }
  }

  return {
    botSent,
    dmSent,
    blockedMuted,
    skippedCooldown,
    skippedThreshold,
  };
}

export async function sendTestStockAlert(opts?: TelegramApiOptions): Promise<{
  ok: boolean;
  sentCount: number;
  error?: string;
}> {
  const cfg = await getTelegramBotConfig();
  const adminIds = cfg.effectiveAdminTelegramIds;
  if (adminIds.length === 0) {
    return {
      ok: false,
      sentCount: 0,
      error:
        "Add at least one Admin Telegram ID in Bot Settings or ADMIN_TELEGRAM_IDS.",
    };
  }

  const sampleText = [
    `📦 <b>Stock Added (Test Alert)</b>`,
    `<b>GrenShop Live In-Bot Stock Alerts Active</b>`,
    `➕ Added: <b>10</b>`,
    `📦 Current stock: <b>25</b>`,
    `💰 Price: <b>4.99 USDT</b>`,
    ``,
    `<i>Automatic restock and back-in-stock notifications are delivered straight inside this bot.</i>`,
  ].join("\n");

  let sentCount = 0;
  let lastError: string | undefined;

  for (const chatId of adminIds) {
    const res = await tgSendMessage(
      chatId,
      sampleText,
      {
        reply_markup: {
          inline_keyboard: [
            [
              { text: "🛍 Browse Shop", callback_data: "m:shop" },
              { text: "🔕 Mute Alerts", callback_data: "sa:off" },
            ],
          ],
        },
      },
      opts
    );
    if (res.ok) {
      sentCount++;
    } else {
      lastError = res.description || res.error;
    }
  }

  if (sentCount === 0) {
    return {
      ok: false,
      sentCount: 0,
      error:
        lastError ||
        "Could not message admin in bot. Send /start to your bot first.",
    };
  }

  return { ok: true, sentCount };
}

export async function sendBotAnnouncementBroadcast(params: {
  messageEn: string;
  messagePt?: string | null;
  previewOnly?: boolean;
  opts?: TelegramApiOptions;
}): Promise<{
  ok: boolean;
  sent: number;
  failed: number;
  blockedMuted: number;
  totalTargeted: number;
  error?: string;
}> {
  if (!isTelegramBotConfigured()) {
    return {
      ok: false,
      sent: 0,
      failed: 0,
      blockedMuted: 0,
      totalTargeted: 0,
      error: "TELEGRAM_BOT_TOKEN is not configured",
    };
  }

  const textEn = params.messageEn.trim().slice(0, 3500);
  const textPt = params.messagePt?.trim().slice(0, 3500) || "";
  if (!textEn) {
    return {
      ok: false,
      sent: 0,
      failed: 0,
      blockedMuted: 0,
      totalTargeted: 0,
      error: "Announcement message is required",
    };
  }

  const formatCard = (locale: BotLocale, isPreview: boolean) => {
    const isPt = locale === "pt-BR";
    const c = STOCK_ALERT_COPY[locale] ?? STOCK_ALERT_COPY.en;
    const body = isPt ? textPt || textEn : textEn;
    const header = c.announcementHeader(isPreview);

    return {
      html: `${header}\n\n${escapeTelegramHtml(body)}`,
      buttons: [
        [
          {
            text: c.browseShop,
            callback_data: "m:shop",
          },
          {
            text: c.muteAlerts,
            callback_data: "sa:off",
          },
        ],
      ] as InlineKeyboardButton[][],
    };
  };

  if (params.previewOnly) {
    const cfg = await getTelegramBotConfig();
    const adminIds = cfg.effectiveAdminTelegramIds;
    if (adminIds.length === 0) {
      return {
        ok: false,
        sent: 0,
        failed: 0,
        blockedMuted: 0,
        totalTargeted: 0,
        error:
          "Add at least one Admin Telegram ID in Bot Settings or ADMIN_TELEGRAM_IDS.",
      };
    }

    let sent = 0;
    let failed = 0;
    let lastError: string | undefined;
    const card = formatCard("en", true);
    for (const chatId of adminIds) {
      const res = await tgSendMessage(
        chatId,
        card.html,
        { reply_markup: { inline_keyboard: card.buttons } },
        params.opts
      );
      if (res.ok) sent++;
      else {
        failed++;
        lastError = res.description || res.error;
      }
    }
    return {
      ok: sent > 0,
      sent,
      failed,
      blockedMuted: 0,
      totalTargeted: adminIds.length,
      ...(sent === 0 ? { error: lastError || "Preview failed" } : {}),
    };
  }

  const recipients = await db
    .select({
      telegramId: telegramBotSessions.telegramId,
      locale: telegramBotSessions.locale,
    })
    .from(telegramBotSessions)
    .where(eq(telegramBotSessions.stockAlertsOptIn, true));

  let sent = 0;
  let failed = 0;
  const blockedIds: string[] = [];
  const pace = !params.opts?.fetchImpl && recipients.length > 20;

  for (const r of recipients) {
    const locale = normalizeBotLocale(r.locale);
    const card = formatCard(locale, false);
    const res = await tgSendMessage(
      r.telegramId,
      card.html,
      { reply_markup: { inline_keyboard: card.buttons } },
      params.opts
    );
    if (res.ok) {
      sent++;
    } else {
      failed++;
      if (isBlockedDeliveryError(res)) {
        blockedIds.push(r.telegramId);
      }
    }
    if (pace) await sleep(35);
  }

  if (blockedIds.length > 0) {
    await db
      .update(telegramBotSessions)
      .set({ stockAlertsOptIn: false, updatedAt: new Date() })
      .where(inArray(telegramBotSessions.telegramId, blockedIds));
  }

  return {
    ok: true,
    sent,
    failed,
    blockedMuted: blockedIds.length,
    totalTargeted: recipients.length,
  };
}
