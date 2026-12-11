import { NextResponse } from "next/server";
import { listEnabledPaymentMethods } from "@/lib/payments/methods";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const methods = await listEnabledPaymentMethods();
    return NextResponse.json({ methods });
  } catch (error) {
    console.error("GET /api/payment-methods error:", error);
    return NextResponse.json(
      { error: "Failed to load payment methods" },
      { status: 500 }
    );
  }
}
