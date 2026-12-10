import crypto from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { codeInventory, orders, products } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import { verifyLiveStockForCheckout } from "@/lib/catalog-sync";
import { getPaymentProvider } from "@/lib/payments";
import {
  createAndPayOrderWithWallet,
  WalletError,
} from "@/lib/wallet/service";

const CreateOrderSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().min(1).max(10),
  paymentMethod: z.enum(["crypto", "wallet"]).default("crypto"),
  network: z.enum(["BEP20", "TRC20", "ERC20", "POLYGON"]).optional(),
  customerEmail: z.string().trim().email(),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

function generateOrderNumber(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `GS-${year}-${suffix}`;
}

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

    const { productId, quantity, paymentMethod, customerEmail } = parsed.data;
    const network = parsed.data.network ?? "BEP20";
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
        idempotencyKey,
      });

      return NextResponse.json(
        { order: result.order, balanceAfterCents: result.balanceAfterCents },
        { status: 201 }
      );
    }

    const [existingOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.idempotencyKey, idempotencyKey))
      .limit(1);

    if (existingOrder) {
      return NextResponse.json({ order: existingOrder });
    }

    const [product] = await db
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.active, true)))
      .limit(1);

    if (!product) {
      return NextResponse.json(
        { error: "Product not found or inactive" },
        { status: 404 }
      );
    }

    const stockCheck = await verifyLiveStockForCheckout(product, quantity);
    if (!stockCheck.ok) {
      return NextResponse.json(
        { error: stockCheck.error },
        { status: stockCheck.status }
      );
    }
    const activeProduct = stockCheck.product;

    if (activeProduct.fulfillmentMode === "instant_code") {
      const [stockRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(codeInventory)
        .where(
          and(
            eq(codeInventory.productId, activeProduct.id),
            eq(codeInventory.status, "available")
          )
        );
      const available = stockRow?.count ?? 0;
      if (available < quantity) {
        return NextResponse.json(
          {
            error: `Only ${available} instant code(s) currently available for this product`,
          },
          { status: 409 }
        );
      }
    }

    const session = await getServerSession();
    const orderId = crypto.randomUUID();
    const orderNumber = generateOrderNumber();
    const totalPriceCents = activeProduct.priceCents * quantity;
    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

    const provider = getPaymentProvider();
    const payment = await provider.createPayment({
      orderId,
      orderNumber,
      amountCents: totalPriceCents,
      network,
      customerEmail: normalizedEmail,
      description: `${activeProduct.titleEn} x${quantity}`,
      ipnCallbackUrl: `${appUrl}/api/webhooks/payments`,
    });

    const [created] = await db
      .insert(orders)
      .values({
        id: orderId,
        orderNumber,
        userId: session?.user?.id ?? null,
        customerEmail: normalizedEmail,
        productId: activeProduct.id,
        quantity,
        unitPriceCents: activeProduct.priceCents,
        totalPriceCents,
        currency: "USDT",
        network,
        paymentProvider: payment.provider,
        providerPaymentId: payment.providerPaymentId,
        payAddress: payment.payAddress,
        payAmount: payment.payAmount,
        paymentStatus: "pending",
        fulfillmentStatus: "unfulfilled",
        idempotencyKey,
        expiresAt: payment.expiresAt,
      })
      .returning();

    return NextResponse.json({ order: created }, { status: 201 });
  } catch (error) {
    if (error instanceof WalletError) {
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
