import crypto from "node:crypto";
import { formatCentsToUsdt } from "./helpers";
import type {
  CreatePaymentInput,
  CreatePaymentResult,
  PaymentProvider,
  PaymentStatus,
  UsdtNetwork,
  WebhookEvent,
} from "./types";

function getSandboxSecret(): string {
  return (
    process.env.SANDBOX_WEBHOOK_SECRET ||
    process.env.BETTER_AUTH_SECRET ||
    "grenshop-dev-sandbox-secret"
  );
}

export function signSandboxWebhook(rawBody: string): string {
  return crypto
    .createHmac("sha256", getSandboxSecret())
    .update(rawBody)
    .digest("hex");
}

function deterministicTestAddress(
  network: UsdtNetwork,
  orderId: string
): string {
  const hash = crypto
    .createHash("sha256")
    .update(`${network}:${orderId}`)
    .digest("hex");

  const net = network.trim().toUpperCase();
  if (net === "TRC20") {
    return `TSandbox${hash.slice(0, 26).toUpperCase()}`;
  }
  if (net === "SOL") {
    return `SoLSandbox${hash.slice(0, 32)}`;
  }
  if (net === "TON") {
    return `UQSandbox${hash.slice(0, 39)}`;
  }
  if (net === "BTC") {
    return `bc1qsandbox${hash.slice(0, 28)}`;
  }
  if (net === "LTC") {
    return `ltc1qsandbox${hash.slice(0, 28)}`;
  }
  return `0x5aNdB0x${hash.slice(0, 33)}`;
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

export class SandboxPaymentProvider implements PaymentProvider {
  readonly name = "sandbox" as const;

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    return {
      provider: "sandbox",
      providerPaymentId: `sbx_${input.orderId}`,
      payAddress: deterministicTestAddress(input.network, input.orderId),
      payAmount: formatCentsToUsdt(input.amountCents),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    };
  }

  verifyWebhookSignature(
    rawBody: string,
    headers: Headers | Record<string, string | undefined>
  ): boolean {
    const signature = readHeader(headers, "x-sandbox-sig");
    if (!signature) return false;

    const expected = signSandboxWebhook(rawBody);
    const a = Buffer.from(signature.toLowerCase(), "utf8");
    const b = Buffer.from(expected.toLowerCase(), "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  parseWebhookEvent(rawBody: string): WebhookEvent {
    const payload = JSON.parse(rawBody) as {
      orderId?: string;
      providerPaymentId?: string;
      status: PaymentStatus;
      receivedCents?: number;
      eventId?: string;
    };

    return {
      provider: "sandbox",
      orderId: payload.orderId,
      providerPaymentId: payload.providerPaymentId,
      externalEventId:
        payload.eventId ?? `sbx_${payload.orderId}_${payload.status}_${Date.now()}`,
      status: payload.status,
      receivedCents: payload.receivedCents,
      rawPayload: payload as unknown as Record<string, unknown>,
    };
  }
}
