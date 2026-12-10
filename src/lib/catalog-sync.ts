import { eq } from "drizzle-orm";
import { db } from "@/db";
import { catalogFeedConfig, products } from "@/db/schema";
import {
  fetchJsonWithLimit,
  parseCatalogFeed,
  upsertImportedProducts,
  VALID_HEADER_NAME,
  validatePublicHttpsUrl,
} from "@/lib/catalog-import";

export const CATALOG_FEED_CONFIG_ID = "default";

export interface PublicCatalogFeedConfig {
  feedUrl: string;
  authHeaderName: string | null;
  hasAuthHeaderValue: boolean;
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
  replaceExisting: boolean;
  syncIntervalSeconds: number;
  liveCheckoutCheck: boolean;
  failClosedOnCheckout: boolean;
  enabled: boolean;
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
  if (!row) return null;
  return {
    feedUrl: row.feedUrl,
    authHeaderName: row.authHeaderName,
    hasAuthHeaderValue: Boolean(row.authHeaderValue),
    replaceExisting: row.replaceExisting,
    syncIntervalSeconds: row.syncIntervalSeconds,
    liveCheckoutCheck: row.liveCheckoutCheck,
    failClosedOnCheckout: row.failClosedOnCheckout,
    enabled: row.enabled,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
    lastSyncStatus: row.lastSyncStatus ?? null,
    lastSyncError: row.lastSyncError ?? null,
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

  const now = new Date();
  const [saved] = await db
    .insert(catalogFeedConfig)
    .values({
      id: CATALOG_FEED_CONFIG_ID,
      feedUrl: safeUrl.toString(),
      authHeaderName: nextHeaderName,
      authHeaderValue: nextHeaderValue,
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

export async function deleteCatalogFeedConfig(): Promise<void> {
  await db
    .delete(catalogFeedConfig)
    .where(eq(catalogFeedConfig.id, CATALOG_FEED_CONFIG_ID));
}

export async function syncConfiguredCatalogFeed(options?: {
  timeoutMs?: number;
  force?: boolean;
}): Promise<CatalogSyncRunResult> {
  if (inFlightSync) {
    return inFlightSync;
  }

  const run = (async (): Promise<CatalogSyncRunResult> => {
    const config = await getCatalogFeedConfig();
    if (!config || (!config.enabled && !options?.force)) {
      return { synced: false, skipped: true };
    }

    try {
      const safeUrl = await validatePublicHttpsUrl(config.feedUrl);
      const reqHeaders: Record<string, string> = {
        Accept: "application/json",
      };
      if (config.authHeaderName && config.authHeaderValue) {
        reqHeaders[config.authHeaderName] = config.authHeaderValue;
      }

      const feedData = await fetchJsonWithLimit(
        safeUrl,
        reqHeaders,
        options?.timeoutMs ?? 10000
      );
      const items = parseCatalogFeed(feedData);
      const result = await upsertImportedProducts(items, config.replaceExisting);

      const now = new Date();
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

      return {
        synced: true,
        imported: result.imported,
        deactivated: result.deactivated,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Catalog sync failed";
      await db
        .update(catalogFeedConfig)
        .set({
          lastSyncStatus: "error",
          lastSyncError: message.slice(0, 500),
          updatedAt: new Date(),
        })
        .where(eq(catalogFeedConfig.id, CATALOG_FEED_CONFIG_ID));
      throw error;
    }
  })().finally(() => {
    inFlightSync = null;
  });

  inFlightSync = run;
  return run;
}

export async function triggerBackgroundCatalogSyncIfStale(): Promise<void> {
  try {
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
