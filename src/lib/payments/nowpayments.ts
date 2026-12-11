import crypto from "node:crypto";
import { formatCentsToUsdt, classifyPaidAmount } from "./helpers";
import type {
  CreatePaymentInput,
  CreatePaymentResult,
  PaymentProvider,
  PaymentStatus,
  UsdtNetwork,
  WebhookEvent,
} from "./types";

const FALLBACK_NOWPAYMENTS_MAP: Record<string, string> = {
  "USDT:BEP20": "usdtbsc",
  "USDC:BEP20": "usdcbsc",
  "USDT:TRC20": "usdttrc20",
  "USDT:ERC20": "usdterc20",
  "USDC:ERC20": "usdc",
  "USDT:POLYGON": "usdtmatic",
  "USDC:POLYGON": "usdcmatic",
  BEP20: "usdtbsc",
  TRC20: "usdttrc20",
  ERC20: "usdterc20",
  POLYGON: "usdtmatic",
};

function resolveFallbackCurrency(token: string | undefined, network: string): string {
  const netUpper = network.trim().toUpperCase();
  const tokUpper = (token ?? "USDT").trim().toUpperCase();
  return (
    FALLBACK_NOWPAYMENTS_MAP[`${tokUpper}:${netUpper}`] ??
    FALLBACK_NOWPAYMENTS_MAP[netUpper] ??
    `${tokUpper.toLowerCase()}${netUpper.toLowerCase()}`
  );
}

function sortObjectKeysRecursively(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeysRecursively);
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.keys(record)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = sortObjectKeysRecursively(record[key]);
        return acc;
      }, {});
  }
  return value;
}

export function computeNowPaymentsSignature(
  payload: Record<string, unknown>,
  ipnSecret: string
): string {
  const sorted = sortObjectKeysRecursively(payload);
  return crypto
    .createHmac("sha512", ipnSecret)
    .update(JSON.stringify(sorted))
    .digest("hex");
}

function classifyCryptoAmountByPayAmount(
  payAmount: number,
  actuallyPaid: number
): PaymentStatus {
  if (actuallyPaid <= 0) return "pending";
  // Allow small 0.5% tolerance on finished payouts for network/precision rounding.
  if (actuallyPaid < payAmount * 0.995) return "underpaid";
  if (actuallyPaid > payAmount * 1.01) return "overpaid";
  return "confirmed";
}

function mapNowPaymentsStatus(
  rawStatus: string,
  expectedUsd?: number,
  payAmount?: number,
  actuallyPaid?: number
): PaymentStatus {
  const status = rawStatus.toLowerCase();
  if (status === "finished") {
    if (
      typeof payAmount === "number" &&
      payAmount > 0 &&
      typeof actuallyPaid === "number"
    ) {
      return classifyCryptoAmountByPayAmount(payAmount, actuallyPaid);
    }
    if (
      typeof expectedUsd === "number" &&
      typeof actuallyPaid === "number" &&
      expectedUsd > 0
    ) {
      return classifyPaidAmount(
        Math.round(expectedUsd * 100),
        Math.round(actuallyPaid * 100)
      );
    }
    return "confirmed";
  }
  if (
    status === "confirming" ||
    status === "confirmed" ||
    status === "sending"
  ) {
    return "confirming";
  }
  if (status === "partially_paid") return "underpaid";
  if (status === "expired") return "expired";
  if (status === "failed" || status === "refunded") return "failed";
  return "pending";
}

function readHeader(
  headers: Headers | Record<string, string | undefined>,
  name: string
): string | undefined {
  if (headers instanceof Headers) {
    return headers.get(name) ?? undefined;
  }
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

export class NowPaymentsProvider implements PaymentProvider {
  readonly name = "nowpayments" as const;

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    const apiKey = process.env.NOWPAYMENTS_API_KEY;
    if (!apiKey) {
      throw new Error("NOWPAYMENTS_API_KEY is not configured");
    }

    const res = await fetch("https://api.nowpayments.io/v1/payment", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        price_amount: Number(formatCentsToUsdt(input.amountCents)),
        price_currency: "usd",
        pay_currency:
          input.nowpaymentsCurrency ??
          resolveFallbackCurrency(input.token, input.network),
        ipn_callback_url: input.ipnCallbackUrl,
        order_id: input.orderId,
        order_description: `${input.orderNumber} - ${input.description}`,
      }),
    });

    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`NOWPayments error (${res.status}): ${detail}`);
    }

    const data = (await res.json()) as {
      payment_id: string | number;
      pay_address: string;
      pay_amount: string | number;
      expiration_estimate_date?: string;
    };

    const expiresAt = data.expiration_estimate_date
      ? new Date(data.expiration_estimate_date)
      : new Date(Date.now() + 30 * 60 * 1000);

    return {
      provider: "nowpayments",
      providerPaymentId: String(data.payment_id),
      payAddress: data.pay_address,
      payAmount: String(data.pay_amount),
      expiresAt,
    };
  }

  verifyWebhookSignature(
    rawBody: string,
    headers: Headers | Record<string, string | undefined>
  ): boolean {
    const secret = process.env.NOWPAYMENTS_IPN_SECRET;
    if (!secret) return false;
    const signature = readHeader(headers, "x-nowpayments-sig");
    if (!signature) return false;

    try {
      const parsed = JSON.parse(rawBody) as Record<string, unknown>;
      const expected = computeNowPaymentsSignature(parsed, secret);
      const a = Buffer.from(signature.toLowerCase(), "utf8");
      const b = Buffer.from(expected.toLowerCase(), "utf8");
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  }

  parseWebhookEvent(rawBody: string): WebhookEvent {
    const payload = JSON.parse(rawBody) as Record<string, unknown>;
    const rawStatus = String(payload.payment_status ?? "waiting");
    const priceAmount =
      typeof payload.price_amount === "number"
        ? payload.price_amount
        : Number(payload.price_amount ?? NaN);
    const payAmount =
      typeof payload.pay_amount === "number"
        ? payload.pay_amount
        : Number(payload.pay_amount ?? NaN);
    const actuallyPaid =
      typeof payload.actually_paid === "number"
        ? payload.actually_paid
        : Number(payload.actually_paid ?? NaN);

    const status = mapNowPaymentsStatus(
      rawStatus,
      Number.isFinite(priceAmount) ? priceAmount : undefined,
      Number.isFinite(payAmount) ? payAmount : undefined,
      Number.isFinite(actuallyPaid) ? actuallyPaid : undefined
    );

    const receivedCents =
      Number.isFinite(payAmount) &&
      payAmount > 0 &&
      Number.isFinite(priceAmount) &&
      priceAmount > 0 &&
      Number.isFinite(actuallyPaid) &&
      actuallyPaid >= 0
        ? Math.round((actuallyPaid / payAmount) * priceAmount * 100)
        : Number.isFinite(actuallyPaid) && actuallyPaid >= 0
          ? Math.round(actuallyPaid * 100)
          : undefined;

    return {
      provider: "nowpayments",
      orderId: payload.order_id ? String(payload.order_id) : undefined,
      providerPaymentId: payload.payment_id
        ? String(payload.payment_id)
        : undefined,
      externalEventId: payload.payment_id
        ? `np_${payload.payment_id}_${rawStatus}`
        : undefined,
      status,
      receivedCents,
      rawPayload: payload,
    };
  }
}
