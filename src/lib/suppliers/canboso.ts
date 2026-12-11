import { z } from "zod";
import type {
  CanbosoProductType,
  OrderSupplierInputs,
  SupplierPurchaseRequirements,
} from "@/db/schema";

export const CANBOSO_BASE_URL = "https://canboso.com";
export const DEFAULT_MARKUP_PERCENT = 35;
export const DEFAULT_MIN_PROFIT_CENTS = 50;

const PRODUCTS_CACHE_TTL_MS = 30_000;
const BALANCE_CACHE_TTL_MS = 60_000;
const BALANCE_FORCE_MIN_INTERVAL_MS = 10_000;
const ORDER_CACHE_TTL_MS = 15_000;

export const CanbosoPurchaseRequirementsSchema = z
  .object({
    customerEmail: z.boolean().optional(),
    customerAccounts: z.boolean().optional(),
    slotMonths: z.boolean().optional(),
    quantityFixed: z.number().int().positive().optional(),
    allowedMonths: z.array(z.number().int().positive()).optional(),
  })
  .passthrough();

export const CanbosoProductSchema = z.object({
  productId: z.string().regex(/^[a-f0-9]{24}$|^slot_chatgpt_business$/i),
  name: z.string(),
  productType: z.enum(["account", "slot", "upgrade_account"]),
  description: z.string().nullish(),
  price: z.object({
    amount: z.number().nonnegative(),
    currency: z.enum(["USD", "VND"]),
  }),
  availability: z.object({
    available: z.number().int().min(0).nullable(),
    sold: z.number().int().min(0).optional(),
  }),
  promotions: z
    .array(
      z
        .object({
          type: z.string().optional(),
          minQty: z.number().optional(),
          percent: z.number().optional(),
          bonusQty: z.number().optional(),
          unitPrice: z.number().optional(),
          unitUsdPrice: z.number().optional(),
        })
        .passthrough()
    )
    .optional()
    .default([]),
  purchaseRequirements: CanbosoPurchaseRequirementsSchema.default({}),
});

export const CanbosoProductsResponseSchema = z.object({
  success: z.literal(true),
  lang: z.string().optional(),
  walletCurrency: z.enum(["USD", "VND"]),
  products: z.array(CanbosoProductSchema),
});

export type CanbosoProduct = z.infer<typeof CanbosoProductSchema>;
export type CanbosoProductsResponse = z.infer<
  typeof CanbosoProductsResponseSchema
>;

export const CanbosoBalanceResponseSchema = z.object({
  success: z.literal(true),
  lang: z.string().optional(),
  currency: z.enum(["USD", "VND"]),
  balance: z.number(),
  updatedAt: z.string().nullable(),
});

export type CanbosoBalanceResponse = z.infer<
  typeof CanbosoBalanceResponseSchema
>;

export const CanbosoDeliveredAccountSchema = z.object({
  user: z.string().optional().default(""),
  password: z.string().optional().default(""),
  verifyEmail: z.string().nullable().optional(),
  expiryText: z.string().nullable().optional(),
  otherInfo: z.string().nullable().optional(),
});

export const CanbosoPurchaseResponseSchema = z.object({
  success: z.literal(true),
  lang: z.string().optional(),
  order: z.object({
    orderCode: z.string(),
    status: z.string(),
    productId: z.string().optional(),
    productName: z.string(),
    productType: z.enum(["account", "slot", "upgrade_account"]),
    quantity: z.number().int(),
    bonusQuantity: z.number().int().optional().default(0),
    finalQuantity: z.number().int().optional(),
    slotMonths: z.number().int().optional(),
    customerEmail: z.string().optional(),
    fulfillmentStatus: z.string().optional(),
    autoCompleted: z.boolean().optional(),
  }),
  payment: z.object({
    amount: z.number(),
    currency: z.enum(["USD", "VND"]),
    balance: z.number(),
    originalAmount: z.number().optional(),
    discountPercent: z.number().optional(),
    discountAmount: z.number().optional(),
  }),
  delivery: z
    .object({
      accounts: z.array(CanbosoDeliveredAccountSchema).optional(),
    })
    .optional(),
});

export type CanbosoPurchaseResponse = z.infer<
  typeof CanbosoPurchaseResponseSchema
>;

export const CanbosoOrderHistoryItemSchema = z.object({
  orderCode: z.string().nullable(),
  productName: z.string().nullable(),
  status: z.string().nullable(),
  quantity: z.number().nullable(),
  payment: z.object({
    amount: z.number().nullable(),
    currency: z.enum(["USD", "VND"]),
  }),
  createdAt: z.string().nullable(),
  paidAt: z.string().nullable(),
  deliveredAt: z.string().nullable(),
});

export const CanbosoOrderHistoryResponseSchema = z.object({
  success: z.literal(true),
  orders: z.array(CanbosoOrderHistoryItemSchema),
});

export type CanbosoOrderHistoryItem = z.infer<
  typeof CanbosoOrderHistoryItemSchema
>;

export interface CanbosoRateLimitState {
  active: boolean;
  untilMs: number | null;
  retryAfterSeconds: number;
  scope: string | null;
  penaltyLevel: number | null;
}

export class CanbosoApiError extends Error {
  status: number;
  code: string | null;
  retryAfterSeconds: number | null;
  balanceInfo: { currency: string; balance: number } | null;
  retryable: boolean;

  constructor(params: {
    message: string;
    status: number;
    code?: string | null;
    retryAfterSeconds?: number | null;
    balanceInfo?: { currency: string; balance: number } | null;
    retryable?: boolean;
  }) {
    super(redactCanbosoSecrets(params.message));
    this.name = "CanbosoApiError";
    this.status = params.status;
    this.code = params.code ?? null;
    this.retryAfterSeconds = params.retryAfterSeconds ?? null;
    this.balanceInfo = params.balanceInfo ?? null;
    this.retryable =
      params.retryable ??
      (params.status === 429 || params.status === 503 || params.status >= 500);
  }
}

let rateLimitedUntilMs: number | null = null;
let lastRateLimitScope: string | null = null;
let lastPenaltyLevel: number | null = null;

const productsCache = new Map<
  string,
  { expiresAt: number; data: CanbosoProductsResponse }
>();
const inFlightProducts = new Map<string, Promise<CanbosoProductsResponse>>();

const balanceCache = new Map<
  string,
  { fetchedAt: number; expiresAt: number; data: CanbosoBalanceResponse }
>();
const inFlightBalance = new Map<string, Promise<CanbosoBalanceResponse>>();

const orderCache = new Map<
  string,
  { expiresAt: number; data: CanbosoOrderHistoryItem | null }
>();

export function resetCanbosoRateLimitStateForTests(): void {
  rateLimitedUntilMs = null;
  lastRateLimitScope = null;
  lastPenaltyLevel = null;
  productsCache.clear();
  inFlightProducts.clear();
  balanceCache.clear();
  inFlightBalance.clear();
  orderCache.clear();
}

export function getCanbosoRateLimitState(
  nowMs = Date.now()
): CanbosoRateLimitState {
  if (!rateLimitedUntilMs || rateLimitedUntilMs <= nowMs) {
    return {
      active: false,
      untilMs: null,
      retryAfterSeconds: 0,
      scope: lastRateLimitScope,
      penaltyLevel: lastPenaltyLevel,
    };
  }
  return {
    active: true,
    untilMs: rateLimitedUntilMs,
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((rateLimitedUntilMs - nowMs) / 1000)
    ),
    scope: lastRateLimitScope,
    penaltyLevel: lastPenaltyLevel,
  };
}

function recordRateLimit(
  retryAfterSeconds: number,
  scope: string | null,
  penaltyLevel: number | null,
  nowMs = Date.now()
): void {
  const clampedSec = Math.max(1, Math.min(86_400, Math.ceil(retryAfterSeconds)));
  rateLimitedUntilMs = Math.max(
    rateLimitedUntilMs ?? 0,
    nowMs + clampedSec * 1000
  );
  lastRateLimitScope = scope;
  lastPenaltyLevel = penaltyLevel;
}

function assertNotRateLimited(nowMs = Date.now()): void {
  const state = getCanbosoRateLimitState(nowMs);
  if (state.active) {
    throw new CanbosoApiError({
      status: 429,
      code: "RATE_LIMITED",
      retryAfterSeconds: state.retryAfterSeconds,
      retryable: true,
      message: `Canboso rate limit active. Retry after ${state.retryAfterSeconds}s.`,
    });
  }
}

export function redactCanbosoSecrets(text: string): string {
  return text
    .replace(/tgb_[a-zA-Z0-9_-]+/g, "tgb_[REDACTED]")
    .replace(/([?&](?:key|api_key)=)[^&\s"']+/gi, "$1[REDACTED]");
}

export function maskCanbosoKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) {
    return "••••••••";
  }
  const prefix = trimmed.startsWith("tgb_") ? "tgb_" : trimmed.slice(0, 4);
  const tail = trimmed.slice(-4);
  return `${prefix}••••••${tail}`;
}

export function computeRetailPriceCents(
  supplierCostCents: number,
  markupPercent = DEFAULT_MARKUP_PERCENT,
  minProfitCents = DEFAULT_MIN_PROFIT_CENTS
): number {
  const safeCost = Math.max(1, Math.round(supplierCostCents));
  const safeMarkup = Math.max(0, Math.min(500, markupPercent));
  const safeMinProfit = Math.max(0, Math.min(100_000, Math.round(minProfitCents)));

  const percentPrice = Math.round((safeCost * (100 + safeMarkup)) / 100);
  const floorPrice = safeCost + safeMinProfit;
  const computed = Math.max(percentPrice, floorPrice);

  return Math.max(1, Math.min(10_000_000, computed));
}

export function extractCanbosoKeyFromUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.hostname !== "canboso.com" &&
      !parsed.hostname.endsWith(".canboso.com")
    ) {
      return null;
    }
    const qKey =
      parsed.searchParams.get("key") ?? parsed.searchParams.get("api_key");
    return qKey?.trim() || null;
  } catch {
    return null;
  }
}

export function resolveCanbosoKey(dbConfig?: {
  canbosoApiKey?: string | null;
  feedUrl?: string | null;
} | null): {
  key: string | null;
  source: "env" | "db" | "none";
  maskedKey: string | null;
} {
  const envKey = process.env.CANBOSO_API_KEY?.trim();
  if (envKey) {
    return {
      key: envKey,
      source: "env",
      maskedKey: maskCanbosoKey(envKey),
    };
  }

  const dbKey = dbConfig?.canbosoApiKey?.trim();
  if (dbKey) {
    return {
      key: dbKey,
      source: "db",
      maskedKey: maskCanbosoKey(dbKey),
    };
  }

  const urlKey = extractCanbosoKeyFromUrl(dbConfig?.feedUrl);
  if (urlKey) {
    return {
      key: urlKey,
      source: "db",
      maskedKey: maskCanbosoKey(urlKey),
    };
  }

  return {
    key: null,
    source: "none",
    maskedKey: null,
  };
}

async function parseErrorResponse(res: Response): Promise<CanbosoApiError> {
  let body: Record<string, unknown> | null = null;
  let textFallback = "";
  try {
    textFallback = await res.text();
    body = JSON.parse(textFallback) as Record<string, unknown>;
  } catch {
    body = null;
  }

  const retryAfterHeader = res.headers.get("retry-after");
  const headerRetrySec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
  const rateLimitObj =
    body && typeof body.rateLimit === "object" && body.rateLimit !== null
      ? (body.rateLimit as Record<string, unknown>)
      : null;
  const bodyRetrySec =
    rateLimitObj && typeof rateLimitObj.retryAfter === "number"
      ? rateLimitObj.retryAfter
      : NaN;

  const retryAfterSeconds = Number.isFinite(headerRetrySec)
    ? headerRetrySec
    : Number.isFinite(bodyRetrySec)
      ? bodyRetrySec
      : res.status === 429
        ? 60
        : null;

  if (res.status === 429) {
    const scope =
      res.headers.get("x-ratelimit-scope") ??
      (rateLimitObj && typeof rateLimitObj.scope === "string"
        ? rateLimitObj.scope
        : null);
    const levelHeader = res.headers.get("x-ratelimit-penalty-level");
    const levelNum = levelHeader
      ? Number(levelHeader)
      : rateLimitObj && typeof rateLimitObj.penaltyLevel === "number"
        ? rateLimitObj.penaltyLevel
        : null;
    recordRateLimit(
      retryAfterSeconds ?? 60,
      scope,
      Number.isFinite(levelNum) ? levelNum : null
    );
  }

  const code =
    body && typeof body.code === "string" ? body.code : null;
  const rawMessage =
    (body && typeof body.message === "string" && body.message) ||
    (textFallback ? textFallback.slice(0, 240) : "") ||
    `Canboso API returned HTTP ${res.status}`;

  const paymentObj =
    body && typeof body.payment === "object" && body.payment !== null
      ? (body.payment as Record<string, unknown>)
      : null;
  const balanceInfo =
    paymentObj &&
    typeof paymentObj.currency === "string" &&
    typeof paymentObj.balance === "number"
      ? { currency: paymentObj.currency, balance: paymentObj.balance }
      : null;

  return new CanbosoApiError({
    status: res.status,
    code,
    retryAfterSeconds,
    balanceInfo,
    message: rawMessage,
    retryable:
      typeof body?.retryable === "boolean"
        ? body.retryable
        : res.status === 429 || res.status >= 500,
  });
}

export async function fetchCanbosoProducts(
  apiKey: string,
  options?: {
    timeoutMs?: number;
    force?: boolean;
    fetchImpl?: typeof fetch;
  }
): Promise<CanbosoProductsResponse> {
  const key = apiKey.trim();
  if (!key) {
    throw new CanbosoApiError({
      status: 401,
      message: "Canboso API key is missing",
      retryable: false,
    });
  }

  const now = Date.now();
  const cached = productsCache.get(key);
  if (!options?.force && cached && cached.expiresAt > now) {
    return cached.data;
  }

  assertNotRateLimited(now);

  const existing = inFlightProducts.get(key);
  if (existing) {
    return existing;
  }

  const doFetch = options?.fetchImpl ?? fetch;
  const promise = (async () => {
    const url = new URL(`${CANBOSO_BASE_URL}/api/v2/telegram-buyer/products`);
    url.searchParams.set("key", key);

    let res: Response;
    try {
      res = await doFetch(url.toString(), {
        method: "GET",
        headers: { Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(options?.timeoutMs ?? 12_000),
      });
    } catch (err) {
      throw new CanbosoApiError({
        status: 503,
        retryable: true,
        message:
          err instanceof Error
            ? `Canboso products request failed: ${err.message}`
            : "Canboso products request failed",
      });
    }

    if (!res.ok) {
      throw await parseErrorResponse(res);
    }

    const json = (await res.json()) as unknown;
    const parsed = CanbosoProductsResponseSchema.parse(json);
    productsCache.set(key, {
      expiresAt: Date.now() + PRODUCTS_CACHE_TTL_MS,
      data: parsed,
    });
    return parsed;
  })().finally(() => {
    inFlightProducts.delete(key);
  });

  inFlightProducts.set(key, promise);
  return promise;
}

export async function fetchCanbosoBalance(
  apiKey: string,
  options?: {
    timeoutMs?: number;
    force?: boolean;
    fetchImpl?: typeof fetch;
  }
): Promise<CanbosoBalanceResponse> {
  const key = apiKey.trim();
  if (!key) {
    throw new CanbosoApiError({
      status: 401,
      message: "Canboso API key is missing",
      retryable: false,
    });
  }

  const now = Date.now();
  const cached = balanceCache.get(key);
  if (cached) {
    const forceBlocked =
      options?.force && now - cached.fetchedAt < BALANCE_FORCE_MIN_INTERVAL_MS;
    if ((!options?.force && cached.expiresAt > now) || forceBlocked) {
      return cached.data;
    }
  }

  assertNotRateLimited(now);

  const existing = inFlightBalance.get(key);
  if (existing) {
    return existing;
  }

  const doFetch = options?.fetchImpl ?? fetch;
  const promise = (async () => {
    const url = new URL(`${CANBOSO_BASE_URL}/api/v2/telegram-buyer/balance`);
    url.searchParams.set("key", key);

    let res: Response;
    try {
      res = await doFetch(url.toString(), {
        method: "GET",
        headers: { Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(options?.timeoutMs ?? 10_000),
      });
    } catch (err) {
      throw new CanbosoApiError({
        status: 503,
        retryable: true,
        message:
          err instanceof Error
            ? `Canboso balance request failed: ${err.message}`
            : "Canboso balance request failed",
      });
    }

    if (!res.ok) {
      throw await parseErrorResponse(res);
    }

    const json = (await res.json()) as unknown;
    const parsed = CanbosoBalanceResponseSchema.parse(json);
    const doneAt = Date.now();
    balanceCache.set(key, {
      fetchedAt: doneAt,
      expiresAt: doneAt + BALANCE_CACHE_TTL_MS,
      data: parsed,
    });
    return parsed;
  })().finally(() => {
    inFlightBalance.delete(key);
  });

  inFlightBalance.set(key, promise);
  return promise;
}

export async function fetchCanbosoOrderByCode(
  apiKey: string,
  orderCode: string,
  options?: {
    timeoutMs?: number;
    force?: boolean;
    fetchImpl?: typeof fetch;
  }
): Promise<CanbosoOrderHistoryItem | null> {
  const key = apiKey.trim();
  const code = orderCode.trim();
  if (!key || !code) {
    throw new CanbosoApiError({
      status: 400,
      message: "API key and orderCode are required",
      retryable: false,
    });
  }

  const cacheKey = `${key}:${code.toUpperCase()}`;
  const now = Date.now();
  const cached = orderCache.get(cacheKey);
  if (!options?.force && cached && cached.expiresAt > now) {
    return cached.data;
  }

  assertNotRateLimited(now);

  const doFetch = options?.fetchImpl ?? fetch;
  const url = new URL(`${CANBOSO_BASE_URL}/api/v2/telegram-buyer/orders`);
  url.searchParams.set("orderCode", code);

  let res: Response;
  try {
    res = await doFetch(url.toString(), {
      method: "GET",
      headers: {
        Accept: "application/json",
        "x-buyer-key": key,
      },
      redirect: "error",
      signal: AbortSignal.timeout(options?.timeoutMs ?? 10_000),
    });
  } catch (err) {
    throw new CanbosoApiError({
      status: 503,
      retryable: true,
      message:
        err instanceof Error
          ? `Canboso order lookup failed: ${err.message}`
          : "Canboso order lookup failed",
    });
  }

  if (res.status === 404) {
    orderCache.set(cacheKey, {
      expiresAt: Date.now() + ORDER_CACHE_TTL_MS,
      data: null,
    });
    return null;
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const json = (await res.json()) as unknown;
  const parsed = CanbosoOrderHistoryResponseSchema.parse(json);
  const item = parsed.orders[0] ?? null;
  orderCache.set(cacheKey, {
    expiresAt: Date.now() + ORDER_CACHE_TTL_MS,
    data: item,
  });
  return item;
}

export interface CanbosoPurchaseParams {
  productId: string;
  productType: CanbosoProductType;
  quantity: number;
  idempotencyKey: string;
  supplierInputs?: OrderSupplierInputs | null;
  fallbackCustomerEmail?: string;
}

export async function purchaseCanbosoProduct(
  apiKey: string,
  params: CanbosoPurchaseParams,
  options?: {
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  }
): Promise<CanbosoPurchaseResponse> {
  const key = apiKey.trim();
  if (!key) {
    throw new CanbosoApiError({
      status: 401,
      message: "Canboso API key is missing",
      retryable: false,
    });
  }
  if (
    params.idempotencyKey.length < 8 ||
    params.idempotencyKey.length > 128
  ) {
    throw new CanbosoApiError({
      status: 400,
      message: "Idempotency-Key must be between 8 and 128 characters",
      retryable: false,
    });
  }

  assertNotRateLimited();

  const body: Record<string, unknown> = {
    key,
    product_id: params.productId,
  };

  if (params.productId === "slot_chatgpt_business") {
    const email =
      params.supplierInputs?.customerEmail?.trim() ||
      params.fallbackCustomerEmail?.trim();
    const slotMonths = params.supplierInputs?.slotMonths ?? 1;
    if (!email) {
      throw new CanbosoApiError({
        status: 400,
        message: "Missing customer_email for ChatGPT Business Slot",
        retryable: false,
      });
    }
    body.customer_email = email;
    body.slot_months = slotMonths;
  } else if (params.productType === "slot") {
    const email =
      params.supplierInputs?.customerEmail?.trim() ||
      params.fallbackCustomerEmail?.trim();
    if (!email) {
      throw new CanbosoApiError({
        status: 400,
        message: "Missing customer_email for slot product",
        retryable: false,
      });
    }
    body.quantity = 1;
    body.customer_email = email;
  } else if (params.productType === "upgrade_account") {
    const accounts = (params.supplierInputs?.customerAccounts ?? [])
      .map((a) => a.trim())
      .filter(Boolean);
    if (accounts.length !== params.quantity) {
      throw new CanbosoApiError({
        status: 400,
        message: `Expected ${params.quantity} account identifier(s) for upgrade_account`,
        retryable: false,
      });
    }
    body.quantity = params.quantity;
    body.customer_accounts = accounts;
  } else {
    body.quantity = params.quantity;
  }

  const doFetch = options?.fetchImpl ?? fetch;
  const url = `${CANBOSO_BASE_URL}/api/v2/telegram-buyer/purchase`;

  let res: Response;
  try {
    res = await doFetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": params.idempotencyKey,
      },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(options?.timeoutMs ?? 20_000),
    });
  } catch (err) {
    throw new CanbosoApiError({
      status: 503,
      retryable: true,
      message:
        err instanceof Error
          ? `Canboso purchase request failed: ${err.message}`
          : "Canboso purchase request failed",
    });
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const json = (await res.json()) as unknown;
  const parsed = CanbosoPurchaseResponseSchema.parse(json);

  // Update cached balance immediately from purchase response if available.
  balanceCache.set(key, {
    fetchedAt: Date.now(),
    expiresAt: Date.now() + BALANCE_CACHE_TTL_MS,
    data: {
      success: true,
      lang: parsed.lang,
      currency: parsed.payment.currency,
      balance: parsed.payment.balance,
      updatedAt: new Date().toISOString(),
    },
  });

  return parsed;
}

export function formatCanbosoDeliveryPayload(
  purchaseRes: CanbosoPurchaseResponse
): string | null {
  const accounts = purchaseRes.delivery?.accounts ?? [];
  if (accounts.length > 0) {
    return accounts
      .map((acc, idx) => {
        const lines: string[] = [];
        if (accounts.length > 1) {
          lines.push(`Account #${idx + 1}`);
        }
        if (acc.user) lines.push(`User: ${acc.user}`);
        if (acc.password) lines.push(`Password: ${acc.password}`);
        if (acc.verifyEmail) lines.push(`Verify Email: ${acc.verifyEmail}`);
        if (acc.expiryText) lines.push(`Expiry: ${acc.expiryText}`);
        if (acc.otherInfo) lines.push(`Notes: ${acc.otherInfo}`);
        return lines.join("\n");
      })
      .filter(Boolean)
      .join("\n\n");
  }

  if (purchaseRes.order.status === "completed") {
    const parts = [
      `Supplier Order: ${purchaseRes.order.orderCode}`,
      purchaseRes.order.customerEmail
        ? `Target Email: ${purchaseRes.order.customerEmail}`
        : null,
      purchaseRes.order.slotMonths
        ? `Duration: ${purchaseRes.order.slotMonths} month(s)`
        : null,
      purchaseRes.order.fulfillmentStatus
        ? `Status: ${purchaseRes.order.fulfillmentStatus}`
        : null,
    ].filter(Boolean);
    return parts.join("\n");
  }

  return null;
}

export function validateOrderSupplierInputs(
  product: {
    supplierProvider?: string | null;
    supplierProductId?: string | null;
    supplierProductType?: CanbosoProductType | null;
    purchaseRequirements?: SupplierPurchaseRequirements | null;
  },
  quantity: number,
  rawInputs: OrderSupplierInputs | null | undefined,
  checkoutEmail: string
):
  | {
      ok: true;
      normalizedInputs: OrderSupplierInputs | null;
      priceMultiplier: number;
    }
  | { ok: false; error: string } {
  if (product.supplierProvider !== "canboso") {
    return { ok: true, normalizedInputs: null, priceMultiplier: 1 };
  }

  const req = product.purchaseRequirements ?? {};
  const productType = product.supplierProductType ?? "account";
  const fixedQty =
    req.quantityFixed ?? (productType === "slot" ? 1 : undefined);

  if (fixedQty !== undefined && quantity !== fixedQty) {
    return {
      ok: false,
      error: `Quantity for this product is fixed at ${fixedQty}`,
    };
  }

  const normalized: OrderSupplierInputs = {};
  let priceMultiplier = 1;

  if (req.customerEmail || productType === "slot") {
    const targetEmail = (
      rawInputs?.customerEmail?.trim() || checkoutEmail.trim()
    ).toLowerCase();
    const emailValid = z.string().email().safeParse(targetEmail);
    if (!emailValid.success) {
      return {
        ok: false,
        error: "Enter a valid target email address for slot invitation",
      };
    }
    normalized.customerEmail = targetEmail;
  }

  if (req.slotMonths || product.supplierProductId === "slot_chatgpt_business") {
    const allowed =
      req.allowedMonths && req.allowedMonths.length > 0
        ? req.allowedMonths
        : [1, 3, 6, 12];
    const selectedMonths = rawInputs?.slotMonths ?? allowed[0];
    if (!allowed.includes(selectedMonths)) {
      return {
        ok: false,
        error: `Invalid slot duration. Allowed months: ${allowed.join(", ")}`,
      };
    }
    normalized.slotMonths = selectedMonths;
    priceMultiplier = selectedMonths;
  }

  if (req.customerAccounts || productType === "upgrade_account") {
    const rawList = rawInputs?.customerAccounts ?? [];
    const cleaned = rawList.map((item) => item.trim()).filter(Boolean);
    if (cleaned.length !== quantity) {
      return {
        ok: false,
        error: `Provide exactly ${quantity} account identifier(s) to upgrade`,
      };
    }
    for (const acc of cleaned) {
      if (acc.length > 500) {
        return {
          ok: false,
          error: "Each account identifier must be 500 characters or fewer",
        };
      }
    }
    const unique = new Set(cleaned.map((a) => a.toLowerCase()));
    if (unique.size !== cleaned.length) {
      return {
        ok: false,
        error: "Duplicate account identifiers are not allowed",
      };
    }
    normalized.customerAccounts = cleaned;
  }

  return {
    ok: true,
    normalizedInputs:
      Object.keys(normalized).length > 0 ? normalized : null,
    priceMultiplier,
  };
}
