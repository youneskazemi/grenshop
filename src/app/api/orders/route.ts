import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { z } from "zod";
import { getServerSession } from "@/lib/auth";
import { createCryptoOrder, OrderCreationError } from "@/lib/orders/create";
import {
  createAndPayOrderWithWallet,
  WalletError,
} from "@/lib/wallet/service";

const SupplierInputsSchema = z.object({
  customerEmail: z.string().trim().optional(),
  slotMonths: z.number().int().positive().optional(),
  customerAccounts: z.array(z.string().trim().max(500)).max(20).optional(),
});

const CreateOrderSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().min(1).max(10),
  paymentMethod: z.enum(["crypto", "wallet"]).default("crypto"),
  paymentMethodId: z.string().trim().min(1).max(64).optional(),
  token: z.string().trim().min(1).max(32).optional(),
  network: z.string().trim().min(1).max(32).optional(),
  customerEmail: z.string().trim().email(),
  supplierInputs: SupplierInputsSchema.optional(),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = CreateOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid order request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const {
      productId,
      quantity,
      paymentMethod,
      paymentMethodId,
      token,
      network,
      customerEmail,
      supplierInputs,
    } = parsed.data;
    const normalizedEmail = customerEmail.toLowerCase();
    const idempotencyKey =
      parsed.data.idempotencyKey ?? crypto.randomUUID();

    if (paymentMethod === "wallet") {
      const session = await getServerSession();
      if (!session?.user) {
        return NextResponse.json(
          { error: "Sign in to pay with your wallet balance" },
          { status: 401 }
        );
      }

      const result = await createAndPayOrderWithWallet({
        userId: session.user.id,
        customerEmail: normalizedEmail,
        productId,
        quantity,
        supplierInputs,
        idempotencyKey,
      });

      return NextResponse.json(
        { order: result.order, balanceAfterCents: result.balanceAfterCents },
        { status: 201 }
      );
    }

    const session = await getServerSession();
    const result = await createCryptoOrder({
      productId,
      quantity,
      paymentMethodId,
      token,
      network,
      customerEmail: normalizedEmail,
      userId: session?.user?.id ?? null,
      supplierInputs,
      idempotencyKey,
    });

    const qrSvg = await QRCode.toString(result.order.payAddress, {
      type: "svg",
      margin: 1,
      color: { dark: "#111827", light: "#FFFFFF" },
    });

    return NextResponse.json(
      { order: result.order, qrSvg },
      { status: result.alreadyExisted ? 200 : 201 }
    );
  } catch (error) {
    if (error instanceof WalletError || error instanceof OrderCreationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("POST /api/orders error:", error);
    return NextResponse.json(
      { error: "Failed to create order" },
      { status: 500 }
    );
  }
}
