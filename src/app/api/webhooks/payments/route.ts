import { NextRequest, NextResponse } from "next/server";
import { processPaymentWebhookEvent } from "@/lib/fulfillment/service";
import { getActivePaymentProviderName, getPaymentProvider } from "@/lib/payments";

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
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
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
