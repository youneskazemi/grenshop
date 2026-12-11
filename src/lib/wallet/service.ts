import crypto from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  codeInventory,
  orders,
  paymentEvents,
  products,
  user,
  walletTopups,
  walletTransactions,
  type FulfillmentStatus,
  type OrderSupplierInputs,
  type PaymentStatus,
  type UsdtNetwork,
  type WalletTransactionType,
} from "@/db/schema";
import { verifyLiveStockForCheckout } from "@/lib/catalog-sync";
import { fulfillCanbosoOrder } from "@/lib/fulfillment/canboso";
import { formatCentsToUsdt, getPaymentProvider } from "@/lib/payments";
import { resolveEnabledPaymentMethod } from "@/lib/payments/methods";
import type { WebhookEvent } from "@/lib/payments/types";
import { validateOrderSupplierInputs } from "@/lib/suppliers/canboso";
import {
  escapeTelegramHtml,
  getPublicAppUrl,
  notifyAdminsTelegram,
  notifyUserTelegramByUserId,
} from "@/lib/telegram/notify";

const SETTLED_PAYMENT_STATUSES = new Set<PaymentStatus>([
  "confirmed",
  "overpaid",
]);

export class WalletError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function generateTopupReference(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `WT-${year}-${suffix}`;
}

function generateOrderNumber(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `GS-${year}-${suffix}`;
}

export async function getUserWalletBalance(userId: string): Promise<number> {
  const [row] = await db
    .select({ walletBalanceCents: user.walletBalanceCents })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return row?.walletBalanceCents ?? 0;
}

export async function getUserWalletSummary(userId: string) {
  const [balanceCents, transactions, topups] = await Promise.all([
    getUserWalletBalance(userId),
    db
      .select()
      .from(walletTransactions)
      .where(eq(walletTransactions.userId, userId))
      .orderBy(desc(walletTransactions.createdAt))
      .limit(50),
    db
      .select()
      .from(walletTopups)
      .where(eq(walletTopups.userId, userId))
      .orderBy(desc(walletTopups.createdAt))
      .limit(20),
  ]);

  return {
    balanceCents,
    transactions,
    topups,
  };
}

export async function adjustUserWalletBalance(params: {
  userId: string;
  type: WalletTransactionType;
  amountCents: number;
  orderId?: string | null;
  topupId?: string | null;
  note?: string | null;
  createdByUserId?: string | null;
  idempotencyKey: string;
}) {
  if (!Number.isInteger(params.amountCents) || params.amountCents === 0) {
    throw new WalletError(400, "Adjustment amount must be a non-zero integer");
  }

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(walletTransactions)
      .where(eq(walletTransactions.idempotencyKey, params.idempotencyKey))
      .limit(1);

    if (existing) {
      return {
        transaction: existing,
        alreadyApplied: true,
        balanceCents: existing.balanceAfterCents,
      };
    }

    const lockedUser = await tx.execute<{
      id: string;
      wallet_balance_cents: number;
    }>(
      sql`SELECT id, wallet_balance_cents
          FROM "user"
          WHERE id = ${params.userId}
          FOR UPDATE`
    );

    const row = lockedUser.rows[0];
    if (!row) {
      throw new WalletError(404, "User not found");
    }

    const nextBalance = row.wallet_balance_cents + params.amountCents;
    if (nextBalance < 0) {
      throw new WalletError(409, "Insufficient wallet balance");
    }

    const now = new Date();
    await tx
      .update(user)
      .set({ walletBalanceCents: nextBalance, updatedAt: now })
      .where(eq(user.id, params.userId));

    const [transaction] = await tx
      .insert(walletTransactions)
      .values({
        id: crypto.randomUUID(),
        userId: params.userId,
        type: params.type,
        amountCents: params.amountCents,
        balanceAfterCents: nextBalance,
        orderId: params.orderId ?? null,
        topupId: params.topupId ?? null,
        note: params.note?.trim() || null,
        createdByUserId: params.createdByUserId ?? null,
        idempotencyKey: params.idempotencyKey,
      })
      .returning();

    return {
      transaction,
      alreadyApplied: false,
      balanceCents: nextBalance,
    };
  });
}

export async function createWalletTopup(params: {
  userId: string;
  amountCents: number;
  paymentMethodId?: string;
  token?: string;
  network?: UsdtNetwork;
  customerEmail: string;
  idempotencyKey?: string;
}) {
  if (
    !Number.isInteger(params.amountCents) ||
    params.amountCents < 100 ||
    params.amountCents > 1_000_000
  ) {
    throw new WalletError(
      400,
      "Top-up amount must be between 1.00 and 10,000.00 USDT"
    );
  }

  const idempotencyKey = params.idempotencyKey ?? crypto.randomUUID();

  const [existing] = await db
    .select()
    .from(walletTopups)
    .where(eq(walletTopups.idempotencyKey, idempotencyKey))
    .limit(1);

  if (existing) {
    return existing;
  }

  const paymentMethod = await resolveEnabledPaymentMethod({
    paymentMethodId: params.paymentMethodId,
    token: params.token,
    network: params.network,
  });
  if (!paymentMethod) {
    throw new WalletError(
      400,
      "Selected payment token or network is currently unavailable"
    );
  }

  const topupId = crypto.randomUUID();
  const referenceNumber = generateTopupReference();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  const payment = await getPaymentProvider().createPayment({
    orderId: topupId,
    orderNumber: referenceNumber,
    amountCents: params.amountCents,
    token: paymentMethod.token,
    network: paymentMethod.network,
    nowpaymentsCurrency: paymentMethod.nowpaymentsCurrency,
    customerEmail: params.customerEmail,
    description: `GrenShop Wallet Top-Up (${referenceNumber})`,
    ipnCallbackUrl: `${appUrl}/api/webhooks/payments`,
  });

  const [created] = await db
    .insert(walletTopups)
    .values({
      id: topupId,
      referenceNumber,
      userId: params.userId,
      amountCents: params.amountCents,
      currency: paymentMethod.token,
      network: paymentMethod.network,
      paymentProvider: payment.provider,
      providerPaymentId: payment.providerPaymentId,
      payAddress: payment.payAddress,
      payAmount: payment.payAmount,
      status: "pending",
      idempotencyKey,
      expiresAt: payment.expiresAt,
    })
    .returning();

  return created;
}

export async function processWalletTopupWebhookEvent(event: WebhookEvent): Promise<{
  found: boolean;
  alreadyCredited: boolean;
  topupId?: string;
  status?: PaymentStatus;
  creditedAmountCents?: number;
  balanceAfterCents?: number;
}> {
  const txRes = await db.transaction(async (tx) => {
    const lockedRes = event.orderId
      ? await tx.execute<{
          id: string;
          reference_number: string;
          user_id: string;
          amount_cents: number;
          currency: string;
          network: UsdtNetwork;
          status: PaymentStatus;
          credited_at: Date | null;
        }>(
          sql`SELECT id, reference_number, user_id, amount_cents, currency, network, status, credited_at
              FROM wallet_topups
              WHERE id = ${event.orderId}
              FOR UPDATE`
        )
      : event.providerPaymentId
        ? await tx.execute<{
            id: string;
            reference_number: string;
            user_id: string;
            amount_cents: number;
            currency: string;
            network: UsdtNetwork;
            status: PaymentStatus;
            credited_at: Date | null;
          }>(
            sql`SELECT id, reference_number, user_id, amount_cents, currency, network, status, credited_at
                FROM wallet_topups
                WHERE provider_payment_id = ${event.providerPaymentId}
                FOR UPDATE`
          )
        : null;

    const topup = lockedRes?.rows[0];
    if (!topup) {
      return { found: false, alreadyCredited: false };
    }

    const wasSettled = SETTLED_PAYMENT_STATUSES.has(topup.status);
    const nextStatus =
      wasSettled && !SETTLED_PAYMENT_STATUSES.has(event.status)
        ? topup.status
        : event.status;
    const now = new Date();

    if (
      SETTLED_PAYMENT_STATUSES.has(nextStatus) &&
      topup.credited_at === null
    ) {
      const creditKey = `topup_credit_${topup.id}`;
      const [existingTx] = await tx
        .select()
        .from(walletTransactions)
        .where(eq(walletTransactions.idempotencyKey, creditKey))
        .limit(1);

      let balanceAfterCents = existingTx?.balanceAfterCents;
      if (!existingTx) {
        const lockedUser = await tx.execute<{
          id: string;
          wallet_balance_cents: number;
        }>(
          sql`SELECT id, wallet_balance_cents
              FROM "user"
              WHERE id = ${topup.user_id}
              FOR UPDATE`
        );
        const u = lockedUser.rows[0];
        if (!u) {
          throw new WalletError(404, "Wallet owner not found");
        }
        balanceAfterCents = u.wallet_balance_cents + topup.amount_cents;
        await tx
          .update(user)
          .set({ walletBalanceCents: balanceAfterCents, updatedAt: now })
          .where(eq(user.id, topup.user_id));

        await tx.insert(walletTransactions).values({
          id: crypto.randomUUID(),
          userId: topup.user_id,
          type: "topup",
          amountCents: topup.amount_cents,
          balanceAfterCents,
          topupId: topup.id,
          note: `${topup.currency} ${topup.network} top-up (${topup.reference_number})`,
          idempotencyKey: creditKey,
        });
      }

      await tx
        .update(walletTopups)
        .set({
          status: nextStatus,
          creditedAt: now,
          updatedAt: now,
        })
        .where(eq(walletTopups.id, topup.id));

      return {
        found: true,
        alreadyCredited: Boolean(existingTx),
        topupId: topup.id,
        userId: topup.user_id,
        referenceNumber: topup.reference_number,
        status: nextStatus,
        creditedAmountCents: existingTx ? 0 : topup.amount_cents,
        balanceAfterCents,
      };
    }

    await tx
      .update(walletTopups)
      .set({
        status: nextStatus,
        updatedAt: now,
      })
      .where(eq(walletTopups.id, topup.id));

    return {
      found: true,
      alreadyCredited: topup.credited_at !== null,
      topupId: topup.id,
      status: nextStatus,
      creditedAmountCents: 0,
    };
  });

  if (
    txRes.found &&
    !txRes.alreadyCredited &&
    (txRes.creditedAmountCents ?? 0) > 0 &&
    txRes.userId
  ) {
    const walletUrl = `${getPublicAppUrl()}/en/wallet`;
    void notifyUserTelegramByUserId(
      txRes.userId,
      [
      `💰 <b>Wallet Top-Up Confirmed</b>`,
      `Credited: <b>+${formatCentsToUsdt(txRes.creditedAmountCents!)} USDT</b> (${escapeTelegramHtml(txRes.referenceNumber ?? "")})`,
      txRes.balanceAfterCents !== undefined
        ? `New balance: <b>${formatCentsToUsdt(txRes.balanceAfterCents)} USDT</b>`
        : null,
      `<a href="${escapeTelegramHtml(walletUrl)}">Open GrenShop Wallet</a>`,
    ]
      .filter(Boolean)
      .join("\n"),
      { category: "wallet" }
    ).catch(() => {});
  }

  return {
    found: txRes.found,
    alreadyCredited: txRes.alreadyCredited,
    topupId: txRes.topupId,
    status: txRes.status,
    creditedAmountCents: txRes.creditedAmountCents,
    balanceAfterCents: txRes.balanceAfterCents,
  };
}

export async function createAndPayOrderWithWallet(params: {
  userId: string;
  customerEmail: string;
  productId: string;
  quantity: number;
  supplierInputs?: OrderSupplierInputs | null;
  idempotencyKey?: string;
}) {
  const idempotencyKey = params.idempotencyKey ?? crypto.randomUUID();
  const normalizedEmail = params.customerEmail.trim().toLowerCase();

  const [existingOrder] = await db
    .select()
    .from(orders)
    .where(eq(orders.idempotencyKey, idempotencyKey))
    .limit(1);

  if (existingOrder) {
    const balanceAfterCents = await getUserWalletBalance(params.userId);
    return { order: existingOrder, balanceAfterCents };
  }

  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, params.productId), eq(products.active, true)))
    .limit(1);

  if (!product) {
    throw new WalletError(404, "Product not found or inactive");
  }

  const inputValidation = validateOrderSupplierInputs(
    product,
    params.quantity,
    params.supplierInputs,
    normalizedEmail
  );
  if (!inputValidation.ok) {
    throw new WalletError(400, inputValidation.error);
  }

  const stockCheck = await verifyLiveStockForCheckout(product, params.quantity);
  if (!stockCheck.ok) {
    throw new WalletError(stockCheck.status, stockCheck.error);
  }
  const activeProduct = stockCheck.product;
  const isCanboso = activeProduct.supplierProvider === "canboso";
  const unitPriceCents =
    activeProduct.priceCents * inputValidation.priceMultiplier;
  const totalPriceCents = unitPriceCents * params.quantity;

  const txResult = await db.transaction(async (tx) => {
    const lockedUser = await tx.execute<{
      id: string;
      wallet_balance_cents: number;
    }>(
      sql`SELECT id, wallet_balance_cents
          FROM "user"
          WHERE id = ${params.userId}
          FOR UPDATE`
    );

    const userRow = lockedUser.rows[0];
    if (!userRow) {
      throw new WalletError(404, "User not found");
    }

    if (userRow.wallet_balance_cents < totalPriceCents) {
      throw new WalletError(409, "Insufficient wallet balance");
    }

    const now = new Date();
    let fulfillmentStatus: FulfillmentStatus = "manual_pending";
    let deliveredPayload: string | null = null;
    let fulfilledAt: Date | null = null;
    let claimedIds: string[] = [];

    if (!isCanboso && activeProduct.fulfillmentMode === "instant_code") {
      const availableRows = await tx.execute<{
        id: string;
        code_value: string;
      }>(
        sql`SELECT id, code_value
            FROM code_inventory
            WHERE product_id = ${activeProduct.id}
              AND status = 'available'
            ORDER BY created_at ASC
            LIMIT ${params.quantity}
            FOR UPDATE SKIP LOCKED`
      );

      if (availableRows.rows.length < params.quantity) {
        throw new WalletError(
          409,
          `Only ${availableRows.rows.length} instant code(s) currently available for this product`
        );
      }

      claimedIds = availableRows.rows.map((r) => r.id);
      deliveredPayload = availableRows.rows.map((r) => r.code_value).join("\n");
      fulfillmentStatus = "fulfilled";
      fulfilledAt = now;
    }

    const balanceAfterCents = userRow.wallet_balance_cents - totalPriceCents;
    await tx
      .update(user)
      .set({ walletBalanceCents: balanceAfterCents, updatedAt: now })
      .where(eq(user.id, params.userId));

    const orderId = crypto.randomUUID();
    const orderNumber = generateOrderNumber();
    const payAmount = formatCentsToUsdt(totalPriceCents);

    const [createdOrder] = await tx
      .insert(orders)
      .values({
        id: orderId,
        orderNumber,
        userId: params.userId,
        customerEmail: normalizedEmail,
        productId: activeProduct.id,
        quantity: params.quantity,
        unitPriceCents,
        totalPriceCents,
        currency: "USDT",
        network: "WALLET",
        paymentProvider: "wallet",
        providerPaymentId: `wlt_${orderId}`,
        payAddress: "GRENSHOP_WALLET",
        payAmount,
        paymentStatus: "confirmed",
        fulfillmentStatus,
        deliveredPayload,
        supplierInputs: inputValidation.normalizedInputs,
        supplierProvider: activeProduct.supplierProvider ?? null,
        supplierOrderStatus: isCanboso ? "queued" : null,
        idempotencyKey,
        expiresAt: now,
        paidAt: now,
        fulfilledAt,
      })
      .returning();

    if (claimedIds.length > 0) {
      await tx
        .update(codeInventory)
        .set({
          status: "delivered",
          orderId,
          deliveredAt: now,
        })
        .where(inArray(codeInventory.id, claimedIds));
    }

    await tx.insert(walletTransactions).values({
      id: crypto.randomUUID(),
      userId: params.userId,
      type: "order_payment",
      amountCents: -totalPriceCents,
      balanceAfterCents,
      orderId,
      note: `Order ${orderNumber} (${activeProduct.titleEn} x${params.quantity})`,
      idempotencyKey: `order_pay_${orderId}`,
    });

    await tx.insert(paymentEvents).values({
      id: crypto.randomUUID(),
      orderId,
      provider: "wallet",
      eventType: "confirmed",
      externalId: orderNumber,
      payload: {
        userId: params.userId,
        walletBalanceAfterCents: balanceAfterCents,
      },
    });

    return { order: createdOrder, balanceAfterCents };
  });

  if (isCanboso) {
    await fulfillCanbosoOrder(txResult.order.id);
    const [refreshedOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, txResult.order.id))
      .limit(1);
    if (refreshedOrder) {
      return {
        order: refreshedOrder,
        balanceAfterCents: txResult.balanceAfterCents,
      };
    }
  } else if (txResult.order.fulfillmentStatus === "fulfilled") {
    const checkoutUrl = `${getPublicAppUrl()}/en/checkout/${txResult.order.id}`;
    void notifyUserTelegramByUserId(
      params.userId,
      [
        `✅ <b>Order ${escapeTelegramHtml(txResult.order.orderNumber)} Delivered</b>`,
        `Item: ${escapeTelegramHtml(activeProduct.titleEn)} (x${params.quantity})`,
        `<a href="${escapeTelegramHtml(checkoutUrl)}">Open your code vault</a>`,
      ].join("\n"),
      { category: "delivery" }
    ).catch(() => {});
  } else if (txResult.order.fulfillmentStatus === "manual_pending") {
    const adminUrl = `${getPublicAppUrl()}/en/admin`;
    void notifyAdminsTelegram(
      [
        `📦 <b>New Paid Manual Order</b>`,
        `Order: <code>${escapeTelegramHtml(txResult.order.orderNumber)}</code>`,
        `Item: ${escapeTelegramHtml(activeProduct.titleEn)} (x${params.quantity})`,
        `<a href="${escapeTelegramHtml(adminUrl)}">Open Fulfillment Queue</a>`,
      ].join("\n"),
      { category: "manual_order" }
    ).catch(() => {});
  }

  return txResult;
}

export async function refundOrderToWallet(params: {
  orderId: string;
  adminUserId: string;
  amountCents?: number;
  note?: string;
}): Promise<{
  ok: true;
  alreadyRefunded: boolean;
  refundedCents: number;
  balanceAfterCents?: number;
}> {
  const txRes = await db.transaction(async (tx) => {
    const lockedOrderRes = await tx.execute<{
      id: string;
      order_number: string;
      user_id: string | null;
      customer_email: string;
      total_price_cents: number;
      payment_status: PaymentStatus;
    }>(
      sql`SELECT id, order_number, user_id, customer_email, total_price_cents, payment_status
          FROM orders
          WHERE id = ${params.orderId}
          FOR UPDATE`
    );

    const order = lockedOrderRes.rows[0];
    if (!order) {
      throw new WalletError(404, "Order not found");
    }

    const refundKey = `order_refund_${order.id}`;
    const [existingRefund] = await tx
      .select()
      .from(walletTransactions)
      .where(eq(walletTransactions.idempotencyKey, refundKey))
      .limit(1);

    if (existingRefund || order.payment_status === "refunded") {
      return {
        ok: true as const,
        alreadyRefunded: true,
        refundedCents: 0,
        balanceAfterCents: existingRefund?.balanceAfterCents,
      };
    }

    if (
      order.payment_status !== "confirmed" &&
      order.payment_status !== "overpaid"
    ) {
      throw new WalletError(
        409,
        "Only confirmed or overpaid orders can be refunded to wallet"
      );
    }

    let targetUserId = order.user_id;
    if (!targetUserId) {
      const userMatch = await tx.execute<{ id: string }>(
        sql`SELECT id
            FROM "user"
            WHERE lower(email) = lower(${order.customer_email})
            LIMIT 1`
      );
      targetUserId = userMatch.rows[0]?.id ?? null;
    }

    if (!targetUserId) {
      throw new WalletError(
        409,
        "Customer has no GrenShop account for wallet refund"
      );
    }

    const refundAmountCents = params.amountCents ?? order.total_price_cents;
    if (
      !Number.isInteger(refundAmountCents) ||
      refundAmountCents <= 0 ||
      refundAmountCents > order.total_price_cents
    ) {
      throw new WalletError(400, "Invalid refund amount");
    }

    const lockedUser = await tx.execute<{
      id: string;
      wallet_balance_cents: number;
    }>(
      sql`SELECT id, wallet_balance_cents
          FROM "user"
          WHERE id = ${targetUserId}
          FOR UPDATE`
    );

    const u = lockedUser.rows[0];
    if (!u) {
      throw new WalletError(404, "Target customer account not found");
    }

    const now = new Date();
    const balanceAfterCents = u.wallet_balance_cents + refundAmountCents;

    await tx
      .update(user)
      .set({ walletBalanceCents: balanceAfterCents, updatedAt: now })
      .where(eq(user.id, targetUserId));

    await tx.insert(walletTransactions).values({
      id: crypto.randomUUID(),
      userId: targetUserId,
      type: "order_refund",
      amountCents: refundAmountCents,
      balanceAfterCents,
      orderId: order.id,
      note: params.note?.trim() || `Refund for order ${order.order_number}`,
      createdByUserId: params.adminUserId,
      idempotencyKey: refundKey,
    });

    if (refundAmountCents === order.total_price_cents) {
      await tx
        .update(orders)
        .set({ paymentStatus: "refunded", updatedAt: now })
        .where(eq(orders.id, order.id));
    }

    await tx.insert(paymentEvents).values({
      id: crypto.randomUUID(),
      orderId: order.id,
      provider: "admin",
      eventType: "refunded_to_wallet",
      externalId: params.adminUserId,
      payload: {
        adminUserId: params.adminUserId,
        targetUserId,
        refundedCents: refundAmountCents,
        note: params.note?.trim() || null,
      },
    });

    return {
      ok: true as const,
      alreadyRefunded: false,
      refundedCents: refundAmountCents,
      balanceAfterCents,
      targetUserId,
      orderNumber: order.order_number,
    };
  });

  if (!txRes.alreadyRefunded && txRes.targetUserId) {
    const walletUrl = `${getPublicAppUrl()}/en/wallet`;
    void notifyUserTelegramByUserId(
      txRes.targetUserId,
      [
      `↩️ <b>Order ${escapeTelegramHtml(txRes.orderNumber ?? "")} Refunded to Wallet</b>`,
      `Credited: <b>+${formatCentsToUsdt(txRes.refundedCents)} USDT</b>`,
      txRes.balanceAfterCents !== undefined
        ? `New balance: <b>${formatCentsToUsdt(txRes.balanceAfterCents)} USDT</b>`
        : null,
      `<a href="${escapeTelegramHtml(walletUrl)}">Open GrenShop Wallet</a>`,
    ]
      .filter(Boolean)
      .join("\n"),
      { category: "wallet" }
    ).catch(() => {});
  }

  return {
    ok: txRes.ok,
    alreadyRefunded: txRes.alreadyRefunded,
    refundedCents: txRes.refundedCents,
    balanceAfterCents: txRes.balanceAfterCents,
  };
}
