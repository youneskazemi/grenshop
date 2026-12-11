import { eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { products } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import {
  getCatalogFeedConfig,
  recalculateCanbosoPrices,
  sanitizeFeedConfig,
  saveCanbosoSettings,
  syncConfiguredCatalogFeed,
} from "@/lib/catalog-sync";
import {
  fulfillCanbosoOrder,
  syncCanbosoOrderStatus,
} from "@/lib/fulfillment/canboso";
import {
  DEFAULT_MARKUP_PERCENT,
  DEFAULT_MIN_PROFIT_CENTS,
  fetchCanbosoBalance,
  getCanbosoRateLimitState,
  redactCanbosoSecrets,
  resolveCanbosoKey,
} from "@/lib/suppliers/canboso";
import {
  checkAndNotifyLowCanbosoBalance,
  DEFAULT_LOW_BALANCE_THRESHOLD_CENTS,
  escapeTelegramHtml,
  getAdminTelegramChatIds,
  getPublicAppUrl,
  isTelegramBotConfigured,
  notifyAdminsTelegram,
} from "@/lib/telegram/notify";

async function requireAdmin() {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

async function getCanbosoProductStats() {
  const rows = await db
    .select({
      total: sql<number>`count(*)::int`,
      active: sql<number>`coalesce(sum(case when ${products.active} then 1 else 0 end), 0)::int`,
      locked: sql<number>`coalesce(sum(case when ${products.priceLocked} then 1 else 0 end), 0)::int`,
      accountCount: sql<number>`coalesce(sum(case when ${products.supplierProductType} = 'account' then 1 else 0 end), 0)::int`,
      slotCount: sql<number>`coalesce(sum(case when ${products.supplierProductType} = 'slot' then 1 else 0 end), 0)::int`,
      upgradeCount: sql<number>`coalesce(sum(case when ${products.supplierProductType} = 'upgrade_account' then 1 else 0 end), 0)::int`,
    })
    .from(products)
    .where(eq(products.supplierProvider, "canboso"));

  return (
    rows[0] ?? {
      total: 0,
      active: 0,
      locked: 0,
      accountCount: 0,
      slotCount: 0,
      upgradeCount: 0,
    }
  );
}

const SaveCanbosoSettingsSchema = z.object({
  markupPercent: z.number().int().min(0).max(500),
  minProfitCents: z.number().int().min(0).max(10_000),
  autoFulfillCanboso: z.boolean(),
  lowBalanceThresholdCents: z.number().int().min(0).max(1_000_000).optional(),
  canbosoApiKey: z.string().trim().max(256).optional(),
  clearCanbosoApiKey: z.boolean().optional(),
  recalculateNow: z.boolean().default(true),
  syncNow: z.boolean().default(false),
});

const CanbosoActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("sync_catalog") }),
  z.object({ action: z.literal("recalculate_prices") }),
  z.object({ action: z.literal("refresh_balance") }),
  z.object({ action: z.literal("test_telegram_alert") }),
  z.object({ action: z.literal("retry_purchase"), orderId: z.string().min(1) }),
  z.object({ action: z.literal("sync_order"), orderId: z.string().min(1) }),
]);

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  const [config, productStats] = await Promise.all([
    getCatalogFeedConfig(),
    getCanbosoProductStats(),
  ]);

  const keyInfo = resolveCanbosoKey(config);
  let balance: {
    currency: string;
    balance: number;
    updatedAt: string | null;
  } | null = null;
  let balanceError: string | null = null;

  const lowBalanceThresholdCents =
    config?.lowBalanceThresholdCents ?? DEFAULT_LOW_BALANCE_THRESHOLD_CENTS;

  if (keyInfo.key) {
    try {
      const b = await fetchCanbosoBalance(keyInfo.key);
      balance = {
        currency: b.currency,
        balance: b.balance,
        updatedAt: b.updatedAt,
      };
      void checkAndNotifyLowCanbosoBalance({
        balanceUsd: b.balance,
        currency: b.currency,
        reason: "Admin balance check",
      }).catch(() => {});
    } catch (err) {
      balanceError = redactCanbosoSecrets(
        err instanceof Error ? err.message : "Could not load Canboso balance"
      );
    }
  }

  const isLowBalance =
    balance !== null &&
    balance.currency === "USD" &&
    lowBalanceThresholdCents > 0 &&
    Math.round(balance.balance * 100) <= lowBalanceThresholdCents;
  const adminChatIds = getAdminTelegramChatIds();

  return NextResponse.json({
    configured: keyInfo.source !== "none",
    keySource: keyInfo.source,
    maskedKey: keyInfo.maskedKey,
    markupPercent: config?.markupPercent ?? DEFAULT_MARKUP_PERCENT,
    minProfitCents: config?.minProfitCents ?? DEFAULT_MIN_PROFIT_CENTS,
    autoFulfillCanboso: config?.autoFulfillCanboso ?? true,
    lowBalanceThresholdCents,
    lastLowBalanceAlertAt: config?.lastLowBalanceAlertAt
      ? config.lastLowBalanceAlertAt.toISOString()
      : null,
    isLowBalance,
    telegramAlertsConfigured:
      isTelegramBotConfigured() && adminChatIds.length > 0,
    adminTelegramCount: adminChatIds.length,
    balance,
    balanceError,
    rateLimit: getCanbosoRateLimitState(),
    productStats,
    feedConfig: sanitizeFeedConfig(config),
  });
}

export async function PUT(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = await request.json();
    const parsed = SaveCanbosoSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid Canboso pricing or API settings" },
        { status: 400 }
      );
    }

    const { recalculateNow, syncNow, ...settingsInput } = parsed.data;
    const saved = await saveCanbosoSettings(settingsInput);

    let recalculatedCount = 0;
    if (recalculateNow) {
      const recalc = await recalculateCanbosoPrices(
        saved.markupPercent,
        saved.minProfitCents
      );
      recalculatedCount = recalc.updatedCount;
    }

    let syncResult = null;
    if (syncNow) {
      syncResult = await syncConfiguredCatalogFeed({
        force: true,
        useCanbosoDirect: true,
      });
    }

    const [freshConfig, productStats] = await Promise.all([
      getCatalogFeedConfig(),
      getCanbosoProductStats(),
    ]);
    const keyInfo = resolveCanbosoKey(freshConfig);

    return NextResponse.json({
      ok: true,
      configured: keyInfo.source !== "none",
      keySource: keyInfo.source,
      maskedKey: keyInfo.maskedKey,
      markupPercent: freshConfig?.markupPercent ?? saved.markupPercent,
      minProfitCents: freshConfig?.minProfitCents ?? saved.minProfitCents,
      autoFulfillCanboso:
        freshConfig?.autoFulfillCanboso ?? saved.autoFulfillCanboso,
      lowBalanceThresholdCents:
        freshConfig?.lowBalanceThresholdCents ?? saved.lowBalanceThresholdCents,
      recalculatedCount,
      syncResult,
      productStats,
      feedConfig: sanitizeFeedConfig(freshConfig),
    });
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Failed to save Canboso settings";
    return NextResponse.json(
      { error: redactCanbosoSecrets(msg) },
      { status: 400 }
    );
  }
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = await request.json();
    const parsed = CanbosoActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid Canboso action payload" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const config = await getCatalogFeedConfig();
    const keyInfo = resolveCanbosoKey(config);

    if (data.action === "sync_catalog") {
      if (!keyInfo.key) {
        return NextResponse.json(
          { error: "Canboso API key is not configured" },
          { status: 400 }
        );
      }
      const syncResult = await syncConfiguredCatalogFeed({
        force: true,
        useCanbosoDirect: true,
      });
      const [freshConfig, productStats] = await Promise.all([
        getCatalogFeedConfig(),
        getCanbosoProductStats(),
      ]);
      return NextResponse.json({
        ok: true,
        syncResult,
        productStats,
        feedConfig: sanitizeFeedConfig(freshConfig),
      });
    }

    if (data.action === "recalculate_prices") {
      const markupPercent = config?.markupPercent ?? DEFAULT_MARKUP_PERCENT;
      const minProfitCents = config?.minProfitCents ?? DEFAULT_MIN_PROFIT_CENTS;
      const res = await recalculateCanbosoPrices(markupPercent, minProfitCents);
      return NextResponse.json({ ok: true, ...res });
    }

    if (data.action === "refresh_balance") {
      if (!keyInfo.key) {
        return NextResponse.json(
          { error: "Canboso API key is not configured" },
          { status: 400 }
        );
      }
      const balance = await fetchCanbosoBalance(keyInfo.key, { force: true });
      const alertCheck = await checkAndNotifyLowCanbosoBalance({
        balanceUsd: balance.balance,
        currency: balance.currency,
        reason: "Manual admin refresh",
      }).catch(() => ({
        isLow: false,
        alerted: false,
        thresholdCents:
          config?.lowBalanceThresholdCents ??
          DEFAULT_LOW_BALANCE_THRESHOLD_CENTS,
      }));
      return NextResponse.json({
        ok: true,
        balance: {
          currency: balance.currency,
          balance: balance.balance,
          updatedAt: balance.updatedAt,
        },
        isLowBalance: alertCheck.isLow,
        alerted: alertCheck.alerted,
        rateLimit: getCanbosoRateLimitState(),
      });
    }

    if (data.action === "test_telegram_alert") {
      if (!isTelegramBotConfigured() || getAdminTelegramChatIds().length === 0) {
        return NextResponse.json(
          {
            error:
              "Set TELEGRAM_BOT_TOKEN and ADMIN_TELEGRAM_IDS in .env to enable Telegram alerts.",
          },
          { status: 400 }
        );
      }

      const thresholdUsd = (
        (config?.lowBalanceThresholdCents ??
          DEFAULT_LOW_BALANCE_THRESHOLD_CENTS) / 100
      ).toFixed(2);
      let balanceLine = "Canboso Balance: unavailable";
      if (keyInfo.key) {
        try {
          const b = await fetchCanbosoBalance(keyInfo.key);
          balanceLine = `Canboso Balance: <b>$${escapeTelegramHtml(b.balance.toFixed(2))} ${escapeTelegramHtml(b.currency)}</b>`;
        } catch {
          // Keep fallback text.
        }
      }

      const adminUrl = `${getPublicAppUrl()}/en/admin`;
      const res = await notifyAdminsTelegram(
        [
          `✅ <b>GrenShop Admin Telegram Alerts Active</b>`,
          balanceLine,
          `Low-balance alert threshold: <b>$${escapeTelegramHtml(thresholdUsd)} USD</b>`,
          `<a href="${escapeTelegramHtml(adminUrl)}">Open GrenShop Admin</a>`,
        ].join("\n")
      );

      if (res.sent === 0) {
        const botHandle = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME
          ? `@${process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME}`
          : "your Telegram bot";
        const hint = res.anyBlocked
          ? `Open ${botHandle} in Telegram and press Start, then click Test again.`
          : res.errors[0] || "Could not deliver Telegram alert.";
        return NextResponse.json({ error: hint }, { status: 400 });
      }

      return NextResponse.json({ ok: true, sent: res.sent });
    }

    if (data.action === "retry_purchase") {
      const res = await fulfillCanbosoOrder(data.orderId, { forceRetry: true });
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error || "Canboso purchase retry failed", result: res },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, result: res });
    }

    if (data.action === "sync_order") {
      const res = await syncCanbosoOrderStatus(data.orderId, { force: true });
      if (!res.ok && !res.skipped) {
        return NextResponse.json(
          { error: res.error || "Could not sync supplier order status", result: res },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, result: res });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Canboso action failed";
    return NextResponse.json(
      { error: redactCanbosoSecrets(msg), rateLimit: getCanbosoRateLimitState() },
      { status: 400 }
    );
  }
}
