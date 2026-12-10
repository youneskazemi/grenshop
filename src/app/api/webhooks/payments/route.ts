import { NextRequest, NextResponse } from "next/server";
import { processPaymentWebhookEvent } from "@/lib/fulfillment/service";
import { getActivePaymentProviderName, getPaymentProvider } from "@/lib/payments";
import { processWalletTopupWebhookEvent } from "@/lib/wallet/service";

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const providerName = request.headers.get("x-nowpayments-sig")
      ? "nowpayments"
      : request.headers.get("x-sandbox-sig")
        ? "sandbox"
        : getActivePaymentProviderName();

    if (
      providerName === "sandbox" &&
      getActivePaymentProviderName() !== "sandbox"
    ) {
      return NextResponse.json(
        { error: "Sandbox webhooks are disabled" },
        { status: 403 }
      );
    }

    const provider = getPaymentProvider(providerName);
    const valid = provider.verifyWebhookSignature(rawBody, request.headers);
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid webhook signature" },
        { status: 401 }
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
    console.error("POST /api/webhooks/payments error:", error);
    return NextResponse.json(
      { error: "Failed to process webhook" },
      { status: 500 }
    );
  }
}
