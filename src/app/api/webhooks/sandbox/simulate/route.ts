import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { processPaymentWebhookEvent } from "@/lib/fulfillment/service";
import { getActivePaymentProviderName, getPaymentProvider } from "@/lib/payments";
import { signSandboxWebhook } from "@/lib/payments/sandbox";
import { processWalletTopupWebhookEvent } from "@/lib/wallet/service";

const SimulateSchema = z.object({
  orderId: z.string().min(1),
  status: z.enum(["confirming", "confirmed", "underpaid", "overpaid", "expired", "failed"]),
});

export async function POST(request: NextRequest) {
  if (getActivePaymentProviderName() !== "sandbox") {
    return NextResponse.json(
      { error: "Sandbox simulator is disabled outside sandbox mode" },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const parsed = SimulateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid simulation payload" },
        { status: 400 }
      );
    }

    const rawBody = JSON.stringify({
      orderId: parsed.data.orderId,
      status: parsed.data.status,
      eventId: `sim_${crypto.randomUUID()}`,
    });

    const signature = signSandboxWebhook(rawBody);
    const provider = getPaymentProvider("sandbox");
    const isValid = provider.verifyWebhookSignature(rawBody, {
      "x-sandbox-sig": signature,
    });

    if (!isValid) {
      return NextResponse.json(
        { error: "Sandbox signature check failed" },
        { status: 500 }
      );
    }

    const event = provider.parseWebhookEvent(rawBody);
    const result = await processPaymentWebhookEvent(event);
    if (!result.found) {
      const topupResult = await processWalletTopupWebhookEvent(event);
      if (!topupResult.found) {
        return NextResponse.json(
          { error: "Order or wallet top-up not found" },
          { status: 404 }
        );
      }
      return NextResponse.json({ ok: true, kind: "wallet_topup", ...topupResult });
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("POST /api/webhooks/sandbox/simulate error:", error);
    return NextResponse.json(
      { error: "Failed to simulate payment" },
      { status: 500 }
    );
  }
}
