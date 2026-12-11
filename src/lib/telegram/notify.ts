import { eq } from "drizzle-orm";
import { db } from "@/db";
import { catalogFeedConfig, user } from "@/db/schema";
import { getTelegramBotConfig } from "@/lib/telegram/config";

export type AdminNotificationCategory =
  | "low_balance"
  | "supplier_error"
  | "underpaid"
  | "manual_order";

export type CustomerNotificationCategory = "delivery" | "wallet";

export const DEFAULT_LOW_BALANCE_THRESHOLD_CENTS = 2000;
export const LOW_BALANCE_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const CATALOG_FEED_CONFIG_ID = "default";

export function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function redactTelegramToken(text: string): string {
  return text.replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot[REDACTED]");
}

export function getAdminTelegramChatIds(): string[] {
  const raw = process.env.ADMIN_TELEGRAM_IDS ?? "";
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((id) => id.trim())
        .filter((id) => /^-?\d+$/.test(id))
    )
  );
}

export function isTelegramBotConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
}

export function getPublicAppUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
}

export async function sendTelegramMessage(
  chatId: string,
  htmlText: string,
  options?: {
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  }
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  blockedByUser?: boolean;
}> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN is not configured" };
  }

  const trimmedChatId = chatId.trim();
  if (!trimmedChatId) {
    return { ok: false, error: "Missing Telegram chat ID" };
  }

  const doFetch = options?.fetchImpl ?? fetch;
  try {
    const res = await doFetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: trimmedChatId,
          text: htmlText,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(options?.timeoutMs ?? 8000),
      }
    );

    if (res.ok) {
      return { ok: true, status: res.status };
    }

    let description = `HTTP ${res.status}`;
    try {
      const json = (await res.json()) as { description?: string };
      if (typeof json.description === "string" && json.description.trim()) {
        description = json.description.trim();
      }
    } catch {
      // Keep HTTP status fallback.
    }

    const blockedByUser = res.status === 403;
    return {
      ok: false,
      status: res.status,
      blockedByUser,
      error: redactTelegramToken(description),
    };
  } catch (err) {
    const rawMsg =
      err instanceof Error ? err.message : "Telegram sendMessage failed";
    return {
      ok: false,
      error: redactTelegramToken(rawMsg),
    };
  }
}

export async function notifyAdminsTelegram(
  htmlText: string,
  options?: { fetchImpl?: typeof fetch; category?: AdminNotificationCategory }
): Promise<{
  sent: number;
  failed: number;
  errors: string[];
  anyBlocked: boolean;
}> {
  if (!isTelegramBotConfigured()) {
    return {
      sent: 0,
      failed: 0,
      errors: ["TELEGRAM_BOT_TOKEN is not configured"],
      anyBlocked: false,
    };
  }

  const botConfig = await getTelegramBotConfig().catch(() => null);
  if (botConfig && options?.category) {
    const allowed =
      options.category === "low_balance"
        ? botConfig.notifyAdminsLowBalance
        : options.category === "supplier_error"
          ? botConfig.notifyAdminsSupplierErrors
          : options.category === "underpaid"
            ? botConfig.notifyAdminsUnderpaid
            : botConfig.notifyAdminsManualOrders;
    if (!allowed) {
      return { sent: 0, failed: 0, errors: [], anyBlocked: false };
    }
  }

  const chatIds = botConfig
    ? botConfig.effectiveAdminTelegramIds
    : getAdminTelegramChatIds();
  if (chatIds.length === 0) {
    return {
      sent: 0,
      failed: 0,
      errors: ["ADMIN_TELEGRAM_IDS is empty"],
      anyBlocked: false,
    };
  }

  let sent = 0;
  let failed = 0;
  let anyBlocked = false;
  const errors: string[] = [];

  for (const chatId of chatIds) {
    const res = await sendTelegramMessage(chatId, htmlText, options);
    if (res.ok) {
      sent++;
    } else {
      failed++;
      if (res.blockedByUser) anyBlocked = true;
      if (res.error) errors.push(res.error);
    }
  }

  return { sent, failed, errors, anyBlocked };
}

export async function notifyUserTelegramByUserId(
  userId: string | null | undefined,
  htmlText: string,
  options?: { fetchImpl?: typeof fetch; category?: CustomerNotificationCategory }
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  if (!userId || !isTelegramBotConfigured()) {
    return { sent: false, skipped: true };
  }

  if (options?.category) {
    const botConfig = await getTelegramBotConfig().catch(() => null);
    if (botConfig) {
      const allowed =
        options.category === "delivery"
          ? botConfig.notifyCustomersDelivery
          : botConfig.notifyCustomersWallet;
      if (!allowed) {
        return { sent: false, skipped: true };
      }
    }
  }

  try {
    const [row] = await db
      .select({ telegramId: user.telegramId })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);

    if (!row?.telegramId) {
      return { sent: false, skipped: true };
    }

    const res = await sendTelegramMessage(row.telegramId, htmlText, options);
    return { sent: res.ok, error: res.error };
  } catch (err) {
    const rawMsg =
      err instanceof Error ? err.message : "Failed to notify Telegram user";
    return { sent: false, error: redactTelegramToken(rawMsg) };
  }
}

export async function checkAndNotifyLowCanbosoBalance(params: {
  balanceUsd: number;
  currency: string;
  reason?: string;
  force?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{ isLow: boolean; alerted: boolean; thresholdCents: number }> {
  const [config] = await db
    .select({
      id: catalogFeedConfig.id,
      lowBalanceThresholdCents: catalogFeedConfig.lowBalanceThresholdCents,
      lastLowBalanceAlertAt: catalogFeedConfig.lastLowBalanceAlertAt,
    })
    .from(catalogFeedConfig)
    .where(eq(catalogFeedConfig.id, CATALOG_FEED_CONFIG_ID))
    .limit(1);

  const thresholdCents =
    config?.lowBalanceThresholdCents ?? DEFAULT_LOW_BALANCE_THRESHOLD_CENTS;

  if (params.currency !== "USD" || thresholdCents <= 0) {
    return { isLow: false, alerted: false, thresholdCents };
  }

  const balanceCents = Math.round(params.balanceUsd * 100);
  const isLow = balanceCents <= thresholdCents;

  if (!isLow) {
    if (config?.lastLowBalanceAlertAt) {
      await db
        .update(catalogFeedConfig)
        .set({ lastLowBalanceAlertAt: null, updatedAt: new Date() })
        .where(eq(catalogFeedConfig.id, CATALOG_FEED_CONFIG_ID));
    }
    return { isLow: false, alerted: false, thresholdCents };
  }

  const lastAlertMs = config?.lastLowBalanceAlertAt?.getTime() ?? null;
  if (
    !params.force &&
    lastAlertMs !== null &&
    Date.now() - lastAlertMs < LOW_BALANCE_COOLDOWN_MS
  ) {
    return { isLow: true, alerted: false, thresholdCents };
  }

  const now = new Date();
  if (config) {
    await db
      .update(catalogFeedConfig)
      .set({ lastLowBalanceAlertAt: now, updatedAt: now })
      .where(eq(catalogFeedConfig.id, CATALOG_FEED_CONFIG_ID));
  } else {
    await db
      .insert(catalogFeedConfig)
      .values({
        id: CATALOG_FEED_CONFIG_ID,
        feedUrl: "https://canboso.com/api/v2/telegram-buyer/products",
        lowBalanceThresholdCents: thresholdCents,
        lastLowBalanceAlertAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
  }

  const thresholdStr = (thresholdCents / 100).toFixed(2);
  const balanceStr = params.balanceUsd.toFixed(2);
  const adminUrl = `${getPublicAppUrl()}/en/admin`;

  const lines = [
    `⚠️ <b>Canboso Low Balance Alert</b>`,
    `Balance: <b>$${escapeTelegramHtml(balanceStr)} USD</b> (threshold: $${escapeTelegramHtml(thresholdStr)} USD)`,
    params.reason ? `Trigger: ${escapeTelegramHtml(params.reason)}` : null,
    `Top up your Canboso wallet to keep automated fulfillment running.`,
    `<a href="${escapeTelegramHtml(adminUrl)}">Open GrenShop Admin</a>`,
  ].filter(Boolean);

  const notifyRes = await notifyAdminsTelegram(lines.join("\n"), {
    category: "low_balance",
    fetchImpl: params.fetchImpl,
  });

  return {
    isLow: true,
    alerted: notifyRes.sent > 0,
    thresholdCents,
  };
}
