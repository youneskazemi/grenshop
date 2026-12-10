import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/auth";
import { refundOrderToWallet, WalletError } from "@/lib/wallet/service";

const RefundSchema = z.object({
  amountUsd: z.number().finite().positive().max(10_000).optional(),
  note: z.string().trim().max(300).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const rawText = await request.text();
    const parsedBody = rawText ? JSON.parse(rawText) : {};
    const parsed = RefundSchema.safeParse(parsedBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid refund payload" },
        { status: 400 }
      );
    }

    const amountCents =
      parsed.data.amountUsd !== undefined
        ? Math.round(parsed.data.amountUsd * 100)
        : undefined;

    const result = await refundOrderToWallet({
      orderId: id,
      adminUserId: session.user.id,
      amountCents,
      note: parsed.data.note,
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof WalletError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("POST /api/admin/orders/[id]/refund error:", error);
    return NextResponse.json(
      { error: "Failed to refund order to wallet" },
      { status: 500 }
    );
  }
}
