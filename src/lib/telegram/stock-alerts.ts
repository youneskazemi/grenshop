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
import {
  escapeTelegramHtml,
  isTelegramBotConfigured,
} from "@/lib/telegram/notify";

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
  locale: "en" | "pt-BR" = "en"
): {
  text: string;
  buttons: InlineKeyboardButton[][];
} {
  const isPt = locale === "pt-BR";
  const rawTitle = isPt ? event.titlePt || event.titleEn : event.titleEn;
  const title = cleanProductTitle(rawTitle);
  const priceText = formatPriceUsdt(event.priceCents);

  const header = isPt
    ? event.kind === "back_in_stock"
      ? "🔥 <b>De Volta ao Estoque!</b>"
      : event.kind === "new_product"
        ? "🆕 <b>Novo Produto Disponivel!</b>"
        : "📦 <b>Estoque Adicionado</b>"
    : event.kind === "back_in_stock"
      ? "🔥 <b>Back in Stock!</b>"
      : event.kind === "new_product"
        ? "🆕 <b>New Product Available!</b>"
        : "📦 <b>Stock Added</b>";

  const lines = isPt
    ? [
        header,
        `<b>${escapeTelegramHtml(title)}</b>`,
        ...(event.added !== null && event.kind !== "new_product"
          ? [`➕ Adicionado: <b>${event.added}</b>`]
          : []),
        `📦 Estoque atual: <b>${event.currentStock !== null ? event.currentStock : "Disponivel"}</b>`,
        `💰 Preco: <b>${escapeTelegramHtml(priceText)}</b>`,
      ]
    : [
        header,
        `<b>${escapeTelegramHtml(title)}</b>`,
        ...(event.added !== null && event.kind !== "new_product"
          ? [`➕ Added: <b>${event.added}</b>`]
          : []),
        `📦 Current stock: <b>${event.currentStock !== null ? event.currentStock : "Available"}</b>`,
        `💰 Price: <b>${escapeTelegramHtml(priceText)}</b>`,
      ];

  const buttons: InlineKeyboardButton[][] = [
    [
      {
        text: isPt ? "🛒 Comprar Agora" : "🛒 Buy Now",
        callback_data: `b:${event.productId}`,
      },
      {
        text: isPt ? "🔎 Ver" : "🔎 View",
        callback_data: `p:${event.productId}`,
      },
    ],
    [
      {
        text: isPt ? "🔕 Silenciar Alertas" : "🔕 Mute Alerts",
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
  locale: "en" | "pt-BR" = "en"
): {
  text: string;
  buttons: InlineKeyboardButton[][];
} {
  const isPt = locale === "pt-BR";
  const shown = events.slice(0, 12);
  const remaining = events.length - shown.length;

  const lines: string[] = [
    isPt
      ? `📢 <b>Atualizacao de Estoque (${events.length} itens)</b>`
      : `📢 <b>Catalog Stock Update (${events.length} items)</b>`,
    "",
  ];

  for (const e of shown) {
    const rawTitle = isPt ? e.titlePt || e.titleEn : e.titleEn;
    const title = cleanProductTitle(rawTitle);
    const shortTitle = title.length > 48 ? `${title.slice(0, 45)}...` : title;
    const price = formatPriceUsdt(e.priceCents);
    const delta =
      e.added !== null && e.kind !== "new_product"
        ? `+${e.added}`
        : isPt
          ? "Novo"
          : "New";
    const stock =
      e.currentStock !== null
        ? `${e.currentStock} ${isPt ? "rest." : "left"}`
        : isPt
          ? "Disp."
          : "Open";
    lines.push(
      `• <b>${escapeTelegramHtml(shortTitle)}</b> — ${delta} (${stock}) · <b>${escapeTelegramHtml(price)}</b>`
    );
  }

  if (remaining > 0) {
    lines.push("");
    lines.push(
      isPt
        ? `<i>...e mais ${remaining} item(ns).</i>`
        : `<i>...and ${remaining} more item(s).</i>`
    );
  }

  const buttons: InlineKeyboardButton[][] = [
    [
      {
        text: isPt ? "🛍 Explorar Loja" : "🛍 Browse Shop",
        callback_data: "m:shop",
      },
      {
        text: isPt ? "🔕 Silenciar Alertas" : "🔕 Mute Alerts",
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
  locale: "en" | "pt-BR"
): {
  text: string;
  buttons: InlineKeyboardButton[][];
} {
  const isPt = locale === "pt-BR";
  const rawTitle = isPt ? event.titlePt || event.titleEn : event.titleEn;
  const title = cleanProductTitle(rawTitle);
  const priceText = formatPriceUsdt(event.priceCents);

  const lines = isPt
    ? [
        `🔔 <b>Produto Disponivel Novamente!</b>`,
        ``,
        `📦 <b>${escapeTelegramHtml(title)}</b>`,
        `📦 Estoque atual: <b>${event.currentStock !== null ? event.currentStock : "Disponivel"}</b>`,
        `💰 Preco: <b>${escapeTelegramHtml(priceText)}</b>`,
      ]
    : [
        `🔔 <b>Back in Stock Alert!</b>`,
        ``,
        `📦 <b>${escapeTelegramHtml(title)}</b>`,
        `📦 Current stock: <b>${event.currentStock !== null ? event.currentStock : "Available"}</b>`,
        `💰 Price: <b>${escapeTelegramHtml(priceText)}</b>`,
      ];

  const buttons: InlineKeyboardButton[][] = [
    [
      {
        text: isPt ? "🛒 Comprar Agora" : "🛒 Buy Now",
        callback_data: `b:${event.productId}`,
      },
      {
        text: isPt ? "🔎 Ver Produto" : "🔎 View Product",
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
  locale: "en" | "pt-BR"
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
        sub.locale === "pt-BR" ? "pt-BR" : "en"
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
      const locale: "en" | "pt-BR" =
        recipient.locale === "pt-BR" ? "pt-BR" : "en";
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

  const formatCard = (locale: "en" | "pt-BR", isPreview: boolean) => {
    const isPt = locale === "pt-BR";
    const body = isPt ? textPt || textEn : textEn;
    const header = isPt
      ? `📣 <b>Comunicado GrenShop${isPreview ? " (Previa)" : ""}</b>`
      : `📣 <b>GrenShop Announcement${isPreview ? " (Preview)" : ""}</b>`;

    return {
      html: `${header}\n\n${escapeTelegramHtml(body)}`,
      buttons: [
        [
          {
            text: isPt ? "🛍 Explorar Loja" : "🛍 Browse Shop",
            callback_data: "m:shop",
          },
          {
            text: isPt ? "🔕 Silenciar Alertas" : "🔕 Mute Alerts",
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
    const locale: "en" | "pt-BR" = r.locale === "pt-BR" ? "pt-BR" : "en";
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
