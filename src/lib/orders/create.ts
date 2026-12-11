import crypto from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  codeInventory,
  orders,
  products,
  type OrderSupplierInputs,
  type UsdtNetwork,
} from "@/db/schema";
import { verifyLiveStockForCheckout } from "@/lib/catalog-sync";
import { getPaymentProvider } from "@/lib/payments";
import { resolveEnabledPaymentMethod } from "@/lib/payments/methods";
import { validateOrderSupplierInputs } from "@/lib/suppliers/canboso";

export class OrderCreationError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "OrderCreationError";
    this.status = status;
  }
}

export function generateOrderNumber(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `GS-${year}-${suffix}`;
}

export async function createCryptoOrder(params: {
  productId: string;
  quantity: number;
  paymentMethodId?: string;
  token?: string;
  network?: UsdtNetwork;
  customerEmail: string;
  userId?: string | null;
  supplierInputs?: OrderSupplierInputs | null;
  idempotencyKey?: string;
}) {
  const normalizedEmail = params.customerEmail.trim().toLowerCase();
  const idempotencyKey = params.idempotencyKey ?? crypto.randomUUID();

  const [existingOrder] = await db
    .select()
    .from(orders)
    .where(eq(orders.idempotencyKey, idempotencyKey))
    .limit(1);

  if (existingOrder) {
    return { order: existingOrder, alreadyExisted: true };
  }

  const paymentMethod = await resolveEnabledPaymentMethod({
    paymentMethodId: params.paymentMethodId,
    token: params.token,
    network: params.network,
  });
  if (!paymentMethod) {
    throw new OrderCreationError(
      400,
      "Selected payment token or network is currently unavailable"
    );
  }

  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, params.productId), eq(products.active, true)))
    .limit(1);

  if (!product) {
    throw new OrderCreationError(404, "Product not found or inactive");
  }

  const inputValidation = validateOrderSupplierInputs(
    product,
    params.quantity,
    params.supplierInputs,
    normalizedEmail
  );
  if (!inputValidation.ok) {
    throw new OrderCreationError(400, inputValidation.error);
  }

  const stockCheck = await verifyLiveStockForCheckout(product, params.quantity);
  if (!stockCheck.ok) {
    throw new OrderCreationError(stockCheck.status, stockCheck.error);
  }
  const activeProduct = stockCheck.product;
  const isCanboso = activeProduct.supplierProvider === "canboso";

  if (!isCanboso && activeProduct.fulfillmentMode === "instant_code") {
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
    if (available < params.quantity) {
      throw new OrderCreationError(
        409,
        `Only ${available} instant code(s) currently available for this product`
      );
    }
  }

  const orderId = crypto.randomUUID();
  const orderNumber = generateOrderNumber();
  const unitPriceCents =
    activeProduct.priceCents * inputValidation.priceMultiplier;
  const totalPriceCents = unitPriceCents * params.quantity;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  const provider = getPaymentProvider();
  const payment = await provider.createPayment({
    orderId,
    orderNumber,
    amountCents: totalPriceCents,
    token: paymentMethod.token,
    network: paymentMethod.network,
    nowpaymentsCurrency: paymentMethod.nowpaymentsCurrency,
    customerEmail: normalizedEmail,
    description: `${activeProduct.titleEn} x${params.quantity}`,
    ipnCallbackUrl: `${appUrl}/api/webhooks/payments`,
  });

  const [created] = await db
    .insert(orders)
    .values({
      id: orderId,
      orderNumber,
      userId: params.userId ?? null,
      customerEmail: normalizedEmail,
      productId: activeProduct.id,
      quantity: params.quantity,
      unitPriceCents,
      totalPriceCents,
      currency: paymentMethod.token,
      network: paymentMethod.network,
      paymentProvider: payment.provider,
      providerPaymentId: payment.providerPaymentId,
      payAddress: payment.payAddress,
      payAmount: payment.payAmount,
      paymentStatus: "pending",
      fulfillmentStatus: "unfulfilled",
      supplierInputs: inputValidation.normalizedInputs,
      supplierProvider: activeProduct.supplierProvider ?? null,
      idempotencyKey,
      expiresAt: payment.expiresAt,
    })
    .returning();

  return { order: created, alreadyExisted: false };
}
