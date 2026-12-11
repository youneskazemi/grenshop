import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { z } from "zod";
import { getServerSession } from "@/lib/auth";
import { createWalletTopup, WalletError } from "@/lib/wallet/service";

const CreateTopupSchema = z.object({
  amountUsd: z.number().finite().min(1).max(10_000),
  paymentMethodId: z.string().trim().min(1).max(64).optional(),
  token: z.string().trim().min(1).max(32).optional(),
  network: z.string().trim().min(1).max(32).optional(),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

export async function POST(request: NextRequest) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = CreateTopupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid top-up request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const amountCents = Math.round(parsed.data.amountUsd * 100);
    const topup = await createWalletTopup({
      userId: session.user.id,
      amountCents,
      paymentMethodId: parsed.data.paymentMethodId,
      token: parsed.data.token,
      network: parsed.data.network,
      customerEmail: session.user.email,
      idempotencyKey: parsed.data.idempotencyKey,
    });

    const qrSvg = await QRCode.toString(topup.payAddress, {
      type: "svg",
      margin: 1,
      color: { dark: "#111827", light: "#FFFFFF" },
    });

    return NextResponse.json({ topup, qrSvg }, { status: 201 });
  } catch (error) {
    if (error instanceof WalletError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("POST /api/wallet/topups error:", error);
    return NextResponse.json(
      { error: "Failed to create wallet top-up" },
      { status: 500 }
    );
  }
}
