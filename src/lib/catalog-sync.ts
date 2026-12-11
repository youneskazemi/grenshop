import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { catalogFeedConfig, products } from "@/db/schema";
import {
  fetchJsonWithLimit,
  parseCatalogFeed,
  upsertImportedProducts,
  VALID_HEADER_NAME,
  validatePublicHttpsUrl,
} from "@/lib/catalog-import";
import {
  CANBOSO_BASE_URL,
  computeRetailPriceCents,
  DEFAULT_MARKUP_PERCENT,
  DEFAULT_MIN_PROFIT_CENTS,
  fetchCanbosoProducts,
  getCanbosoRateLimitState,
  redactCanbosoSecrets,
  resolveCanbosoKey,
} from "@/lib/suppliers/canboso";
import { DEFAULT_LOW_BALANCE_THRESHOLD_CENTS } from "@/lib/telegram/notify";

export const CATALOG_FEED_CONFIG_ID = "default";

export interface PublicCatalogFeedConfig {
  feedUrl: string;
  authHeaderName: string | null;
  hasAuthHeaderValue: boolean;
  hasCanbosoApiKey: boolean;
  canbosoKeySource: "env" | "db" | "none";
  maskedCanbosoKey: string | null;
  markupPercent: number;
  minProfitCents: number;
  autoFulfillCanboso: boolean;
  lowBalanceThresholdCents: number;
  lastLowBalanceAlertAt: string | null;
  replaceExisting: boolean;
  syncIntervalSeconds: number;
  liveCheckoutCheck: boolean;
  failClosedOnCheckout: boolean;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastSyncStatus: "ok" | "error" | null;
  lastSyncError: string | null;
  lastImportedCount: number | null;
}

export interface SaveCatalogFeedInput {
  feedUrl: string;
  authHeaderName?: string;
  authHeaderValue?: string;
  clearAuthHeader?: boolean;
  canbosoApiKey?: string;
  clearCanbosoApiKey?: boolean;
  markupPercent?: number;
  minProfitCents?: number;
  autoFulfillCanboso?: boolean;
  replaceExisting: boolean;
  syncIntervalSeconds: number;
  liveCheckoutCheck: boolean;
  failClosedOnCheckout: boolean;
  enabled: boolean;
}

export interface SaveCanbosoSettingsInput {
  markupPercent: number;
  minProfitCents: number;
  autoFulfillCanboso: boolean;
  lowBalanceThresholdCents?: number;
  canbosoApiKey?: string;
  clearCanbosoApiKey?: boolean;
}

export interface CatalogSyncRunResult {
  synced: boolean;
  skipped?: boolean;
  imported?: number;
  deactivated?: number;
}

type CatalogFeedRow = typeof catalogFeedConfig.$inferSelect;
type ProductRow = typeof products.$inferSelect;

let inFlightSync: Promise<CatalogSyncRunResult> | null = null;

export function sanitizeFeedConfig(
  row: CatalogFeedRow | null
): PublicCatalogFeedConfig | null {
  const keyInfo = resolveCanbosoKey(row);
  if (!row) {
    if (keyInfo.source === "none") return null;
    return {
      feedUrl: "",
      authHeaderName: null,
      hasAuthHeaderValue: false,
      hasCanbosoApiKey: true,
      canbosoKeySource: keyInfo.source,
      maskedCanbosoKey: keyInfo.maskedKey,
      markupPercent: DEFAULT_MARKUP_PERCENT,
      minProfitCents: DEFAULT_MIN_PROFIT_CENTS,
      autoFulfillCanboso: true,
      lowBalanceThresholdCents: DEFAULT_LOW_BALANCE_THRESHOLD_CENTS,
      lastLowBalanceAlertAt: null,
      replaceExisting: false,
      syncIntervalSeconds: 120,
      liveCheckoutCheck: true,
      failClosedOnCheckout: false,
      enabled: true,
      lastSyncedAt: null,
      lastSyncStatus: null,
      lastSyncError: null,
      lastImportedCount: null,
    };
  }
  return {
    feedUrl: redactCanbosoSecrets(row.feedUrl),
    authHeaderName: row.authHeaderName,
    hasAuthHeaderValue: Boolean(row.authHeaderValue),
    hasCanbosoApiKey: keyInfo.source !== "none",
    canbosoKeySource: keyInfo.source,
    maskedCanbosoKey: keyInfo.maskedKey,
    markupPercent: row.markupPercent,
    minProfitCents: row.minProfitCents,
    autoFulfillCanboso: row.autoFulfillCanboso,
    lowBalanceThresholdCents: row.lowBalanceThresholdCents,
    lastLowBalanceAlertAt: row.lastLowBalanceAlertAt
      ? row.lastLowBalanceAlertAt.toISOString()
      : null,
    replaceExisting: row.replaceExisting,
    syncIntervalSeconds: row.syncIntervalSeconds,
    liveCheckoutCheck: row.liveCheckoutCheck,
    failClosedOnCheckout: row.failClosedOnCheckout,
    enabled: row.enabled,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
    lastSyncStatus: row.lastSyncStatus ?? null,
    lastSyncError: row.lastSyncError ? redactCanbosoSecrets(row.lastSyncError) : null,
    lastImportedCount: row.lastImportedCount ?? null,
  };
}

export async function getCatalogFeedConfig(): Promise<CatalogFeedRow | null> {
  const [row] = await db
    .select()
    .from(catalogFeedConfig)
    .where(eq(catalogFeedConfig.id, CATALOG_FEED_CONFIG_ID))
    .limit(1);
  return row ?? null;
}

export async function saveCatalogFeedConfig(
  input: SaveCatalogFeedInput
): Promise<CatalogFeedRow> {
  const safeUrl = await validatePublicHttpsUrl(input.feedUrl.trim());
  const clampedInterval = Math.min(
    3600,
    Math.max(30, Math.round(input.syncIntervalSeconds))
  );

  const trimmedHeaderName = input.authHeaderName?.trim() ?? "";
  if (trimmedHeaderName && !VALID_HEADER_NAME.test(trimmedHeaderName)) {
    throw new Error("Invalid auth header name");
  }

  const existing = await getCatalogFeedConfig();
  const clearHeader = Boolean(input.clearAuthHeader) || !trimmedHeaderName;
  const trimmedHeaderValue = input.authHeaderValue?.trim() ?? "";

  let nextHeaderName: string | null = null;
  let nextHeaderValue: string | null = null;

  if (!clearHeader) {
    nextHeaderName = trimmedHeaderName;
    nextHeaderValue = trimmedHeaderValue
      ? trimmedHeaderValue
      : (existing?.authHeaderValue ?? null);
    if (!nextHeaderValue) {
      nextHeaderName = null;
    }
  }

  const nextMarkupPercent =
    input.markupPercent !== undefined
      ? Math.max(0, Math.min(500, Math.round(input.markupPercent)))
      : (existing?.markupPercent ?? DEFAULT_MARKUP_PERCENT);
  const nextMinProfitCents =
    input.minProfitCents !== undefined
      ? Math.max(0, Math.min(100_000, Math.round(input.minProfitCents)))
      : (existing?.minProfitCents ?? DEFAULT_MIN_PROFIT_CENTS);
  const nextAutoFulfill =
    input.autoFulfillCanboso ?? existing?.autoFulfillCanboso ?? true;
  const trimmedCanbosoKey = input.canbosoApiKey?.trim() ?? "";
  const nextCanbosoApiKey = input.clearCanbosoApiKey
    ? null
    : trimmedCanbosoKey
      ? trimmedCanbosoKey
      : (existing?.canbosoApiKey ?? null);

  const now = new Date();
  const [saved] = await db
    .insert(catalogFeedConfig)
    .values({
      id: CATALOG_FEED_CONFIG_ID,
      feedUrl: safeUrl.toString(),
      authHeaderName: nextHeaderName,
      authHeaderValue: nextHeaderValue,
      canbosoApiKey: nextCanbosoApiKey,
      markupPercent: nextMarkupPercent,
      minProfitCents: nextMinProfitCents,
      autoFulfillCanboso: nextAutoFulfill,
      replaceExisting: input.replaceExisting,
      syncIntervalSeconds: clampedInterval,
      liveCheckoutCheck: input.liveCheckoutCheck,
      failClosedOnCheckout: input.failClosedOnCheckout,
      enabled: input.enabled,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: catalogFeedConfig.id,
      set: {
        feedUrl: safeUrl.toString(),
        authHeaderName: nextHeaderName,
        authHeaderValue: nextHeaderValue,
        canbosoApiKey: nextCanbosoApiKey,
        markupPercent: nextMarkupPercent,
        minProfitCents: nextMinProfitCents,
        autoFulfillCanboso: nextAutoFulfill,
        replaceExisting: input.replaceExisting,
        syncIntervalSeconds: clampedInterval,
        liveCheckoutCheck: input.liveCheckoutCheck,
        failClosedOnCheckout: input.failClosedOnCheckout,
        enabled: input.enabled,
        updatedAt: now,
      },
    })
    .returning();

  return saved;
}

export async function saveCanbosoSettings(
  input: SaveCanbosoSettingsInput
): Promise<CatalogFeedRow> {
  const existing = await getCatalogFeedConfig();
  const nextMarkup = Math.max(0, Math.min(500, Math.round(input.markupPercent)));
  const nextMinProfit = Math.max(
    0,
    Math.min(100_000, Math.round(input.minProfitCents))
  );
  const nextThreshold =
    input.lowBalanceThresholdCents !== undefined
      ? Math.max(0, Math.min(1_000_000, Math.round(input.lowBalanceThresholdCents)))
      : (existing?.lowBalanceThresholdCents ?? DEFAULT_LOW_BALANCE_THRESHOLD_CENTS);
  const trimmedKey = input.canbosoApiKey?.trim() ?? "";
  const nextCanbosoKey = input.clearCanbosoApiKey
    ? null
    : trimmedKey
      ? trimmedKey
      : (existing?.canbosoApiKey ?? null);

  const now = new Date();
  const [saved] = await db
    .insert(catalogFeedConfig)
    .values({
      id: CATALOG_FEED_CONFIG_ID,
      feedUrl:
        existing?.feedUrl ??
        `${CANBOSO_BASE_URL}/api/v2/telegram-buyer/products`,
      authHeaderName: existing?.authHeaderName ?? null,
      authHeaderValue: existing?.authHeaderValue ?? null,
      canbosoApiKey: nextCanbosoKey,
      markupPercent: nextMarkup,
      minProfitCents: nextMinProfit,
      autoFulfillCanboso: input.autoFulfillCanboso,
      lowBalanceThresholdCents: nextThreshold,
      replaceExisting: existing?.replaceExisting ?? false,
      syncIntervalSeconds: existing?.syncIntervalSeconds ?? 120,
      liveCheckoutCheck: existing?.liveCheckoutCheck ?? true,
      failClosedOnCheckout: existing?.failClosedOnCheckout ?? false,
      enabled: existing?.enabled ?? true,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: catalogFeedConfig.id,
      set: {
        canbosoApiKey: nextCanbosoKey,
        markupPercent: nextMarkup,
        minProfitCents: nextMinProfit,
        autoFulfillCanboso: input.autoFulfillCanboso,
        lowBalanceThresholdCents: nextThreshold,
        updatedAt: now,
      },
    })
    .returning();

  return saved;
}

export async function recalculateCanbosoPrices(
  markupPercent: number,
  minProfitCents: number
): Promise<{ updatedCount: number }> {
  const rows = await db
    .select({
      id: products.id,
      priceCents: products.priceCents,
      supplierPriceCents: products.supplierPriceCents,
    })
    .from(products)
    .where(
      and(
        eq(products.supplierProvider, "canboso"),
        eq(products.priceLocked, false),
        isNotNull(products.supplierPriceCents)
      )
    );

  let updatedCount = 0;
  await db.transaction(async (tx) => {
    for (const row of rows) {
      if (row.supplierPriceCents === null) continue;
      const nextPriceCents = computeRetailPriceCents(
        row.supplierPriceCents,
        markupPercent,
        minProfitCents
      );
      if (nextPriceCents !== row.priceCents) {
        await tx
          .update(products)
          .set({ priceCents: nextPriceCents })
          .where(eq(products.id, row.id));
        updatedCount++;
      }
    }
  });

  return { updatedCount };
}

export async function deleteCatalogFeedConfig(): Promise<void> {
  await db
    .delete(catalogFeedConfig)
    .where(eq(catalogFeedConfig.id, CATALOG_FEED_CONFIG_ID));
}

export async function syncConfiguredCatalogFeed(options?: {
  timeoutMs?: number;
  force?: boolean;
  useCanbosoDirect?: boolean;
}): Promise<CatalogSyncRunResult> {
  if (inFlightSync) {
    return inFlightSync;
  }

  const run = (async (): Promise<CatalogSyncRunResult> => {
    const config = await getCatalogFeedConfig();
    const keyInfo = resolveCanbosoKey(config);
    const isCanbosoFeedUrl =
      Boolean(config?.feedUrl) &&
      config!.feedUrl.includes("canboso.com/api/v2/telegram-buyer/products");
    const shouldUseCanbosoDirect =
      Boolean(keyInfo.key) &&
      (Boolean(options?.useCanbosoDirect) || isCanbosoFeedUrl || !config);

    if (!shouldUseCanbosoDirect && (!config || (!config.enabled && !options?.force))) {
      return { synced: false, skipped: true };
    }
    if (shouldUseCanbosoDirect && config && !config.enabled && !options?.force) {
      return { synced: false, skipped: true };
    }

    const markupPercent = config?.markupPercent ?? DEFAULT_MARKUP_PERCENT;
    const minProfitCents = config?.minProfitCents ?? DEFAULT_MIN_PROFIT_CENTS;

    try {
      let feedData: unknown;
      if (shouldUseCanbosoDirect && keyInfo.key) {
        feedData = await fetchCanbosoProducts(keyInfo.key, {
          timeoutMs: options?.timeoutMs ?? 12_000,
          force: options?.force,
        });
      } else if (config) {
        const safeUrl = await validatePublicHttpsUrl(config.feedUrl);
        const reqHeaders: Record<string, string> = {
          Accept: "application/json",
        };
        if (config.authHeaderName && config.authHeaderValue) {
          reqHeaders[config.authHeaderName] = config.authHeaderValue;
        }

        feedData = await fetchJsonWithLimit(
          safeUrl,
          reqHeaders,
          options?.timeoutMs ?? 10000
        );
      } else {
        return { synced: false, skipped: true };
      }

      const items = parseCatalogFeed(feedData, {
        markupPercent,
        minProfitCents,
      });
      const result = await upsertImportedProducts(
        items,
        config?.replaceExisting ?? false
      );

      const now = new Date();
      if (config) {
        await db
          .update(catalogFeedConfig)
          .set({
            lastSyncedAt: now,
            lastSyncStatus: "ok",
            lastSyncError: null,
            lastImportedCount: result.imported,
            updatedAt: now,
          })
          .where(eq(catalogFeedConfig.id, CATALOG_FEED_CONFIG_ID));
      } else if (shouldUseCanbosoDirect) {
        await db
          .insert(catalogFeedConfig)
          .values({
            id: CATALOG_FEED_CONFIG_ID,
            feedUrl: `${CANBOSO_BASE_URL}/api/v2/telegram-buyer/products`,
            markupPercent,
            minProfitCents,
            autoFulfillCanboso: true,
            lastSyncedAt: now,
            lastSyncStatus: "ok",
            lastSyncError: null,
            lastImportedCount: result.imported,
            updatedAt: now,
          })
          .onConflictDoNothing();
      }

      return {
        synced: true,
        imported: result.imported,
        deactivated: result.deactivated,
      };
    } catch (error) {
      const rawMessage =
        error instanceof Error ? error.message : "Catalog sync failed";
      const message = redactCanbosoSecrets(rawMessage).slice(0, 500);
      if (config) {
        await db
          .update(catalogFeedConfig)
          .set({
            lastSyncStatus: "error",
            lastSyncError: message,
            updatedAt: new Date(),
          })
          .where(eq(catalogFeedConfig.id, CATALOG_FEED_CONFIG_ID));
      }
      throw new Error(message);
    }
  })().finally(() => {
    inFlightSync = null;
  });

  inFlightSync = run;
  return run;
}

export async function triggerBackgroundCatalogSyncIfStale(): Promise<void> {
  try {
    if (process.env.DISABLE_BACKGROUND_CATALOG_SYNC === "1") return;
    if (inFlightSync) return;
    const config = await getCatalogFeedConfig();
    if (!config || !config.enabled) return;

    const isStale =
      !config.lastSyncedAt ||
      Date.now() - config.lastSyncedAt.getTime() >=
        config.syncIntervalSeconds * 1000;

    if (!isStale) return;

    void syncConfiguredCatalogFeed({ timeoutMs: 8000 }).catch((err) => {
      console.error("Background catalog sync error:", err);
    });
  } catch (err) {
    console.error("Background catalog sync check error:", err);
  }
}

export type CheckoutStockCheckResult =
  | { ok: true; product: ProductRow }
  | { ok: false; status: number; error: string };

function checkProductStockBounds(
  product: ProductRow,
  quantity: number
): CheckoutStockCheckResult {
  if (!product.active) {
    return {
      ok: false,
      status: 409,
      error: "This product is no longer available",
    };
  }
  if (product.externalStock !== null && product.externalStock < quantity) {
    return {
      ok: false,
      status: 409,
      error: `Only ${product.externalStock} item(s) currently available in live stock`,
    };
  }
  return { ok: true, product };
}

export async function verifyLiveStockForCheckout(
  product: ProductRow,
  quantity: number
): Promise<CheckoutStockCheckResult> {
  const config = await getCatalogFeedConfig();
  if (!config || !config.enabled || !config.liveCheckoutCheck) {
    return checkProductStockBounds(product, quantity);
  }

  const recentlySynced =
    config.lastSyncedAt !== null &&
    Date.now() - config.lastSyncedAt.getTime() < 30_000;
  const rateLimit = getCanbosoRateLimitState();

  if (recentlySynced || rateLimit.active) {
    return checkProductStockBounds(product, quantity);
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const syncPromise = syncConfiguredCatalogFeed({ timeoutMs: 3500 });
    // Prevent unhandled rejection if timeout fires first and background promise rejects later.
    syncPromise.catch(() => {});

    await Promise.race([
      syncPromise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Live stock check timed out")),
          3500
        );
      }),
    ]);

    const [fresh] = await db
      .select()
      .from(products)
      .where(eq(products.id, product.id))
      .limit(1);

    if (!fresh) {
      return {
        ok: false,
        status: 409,
        error: "This product is no longer available",
      };
    }

    return checkProductStockBounds(fresh, quantity);
  } catch {
    if (config.failClosedOnCheckout) {
      return {
        ok: false,
        status: 503,
        error:
          "Unable to verify live supplier stock right now. Please try again shortly.",
      };
    }
    return checkProductStockBounds(product, quantity);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
