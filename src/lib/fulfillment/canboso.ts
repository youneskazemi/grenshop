import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  orders,
  paymentEvents,
  products,
  type CanbosoProductType,
  type FulfillmentStatus,
  type OrderSupplierInputs,
} from "@/db/schema";
import { getCatalogFeedConfig } from "@/lib/catalog-sync";
import {
  CanbosoApiError,
  fetchCanbosoOrderByCode,
  formatCanbosoDeliveryPayload,
  purchaseCanbosoProduct,
  redactCanbosoSecrets,
  resolveCanbosoKey,
} from "@/lib/suppliers/canboso";
import {
  checkAndNotifyLowCanbosoBalance,
  escapeTelegramHtml,
  getPublicAppUrl,
  notifyAdminsTelegram,
  notifyUserTelegramByUserId,
} from "@/lib/telegram/notify";

export interface FulfillCanbosoResult {
  ok: boolean;
  skipped?: boolean;
  status: FulfillmentStatus;
  orderCode?: string;
  error?: string;
}

export async function fulfillCanbosoOrder(
  orderId: string,
  options?: {
    forceRetry?: boolean;
    fetchImpl?: typeof fetch;
  }
): Promise<FulfillCanbosoResult> {
  const config = await getCatalogFeedConfig();
  if (!options?.forceRetry && config && !config.autoFulfillCanboso) {
    return {
      ok: false,
      skipped: true,
      status: "manual_pending",
      error: "Canboso auto-fulfillment is disabled",
    };
  }

  const keyInfo = resolveCanbosoKey(config);
  if (!keyInfo.key) {
    const msg = "Canboso API key is not configured";
    await db
      .update(orders)
      .set({
        supplierOrderStatus: "failed",
        supplierError: msg,
        updatedAt: new Date(),
      })
      .where(
        sql`${orders.id} = ${orderId} AND ${orders.supplierOrderCode} IS NULL`
      );
    return { ok: false, status: "manual_pending", error: msg };
  }

  const claimedRes = await db.execute<{
    id: string;
    order_number: string;
    user_id: string | null;
    product_id: string;
    quantity: number;
    customer_email: string;
    supplier_inputs: OrderSupplierInputs | null;
  }>(
    sql`UPDATE orders
        SET supplier_order_status = 'submitting', updated_at = NOW()
        WHERE id = ${orderId}
          AND payment_status IN ('confirmed', 'overpaid')
          AND fulfillment_status != 'fulfilled'
          AND supplier_order_code IS NULL
          AND (supplier_order_status IS NULL OR supplier_order_status IN ('queued', 'failed', 'rate_limited'))
        RETURNING id, order_number, user_id, product_id, quantity, customer_email, supplier_inputs`
  );

  const claimed = claimedRes.rows[0];
  if (!claimed) {
    const [existing] = await db
      .select({
        fulfillmentStatus: orders.fulfillmentStatus,
        supplierOrderCode: orders.supplierOrderCode,
      })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    return {
      ok: Boolean(existing?.supplierOrderCode),
      skipped: true,
      status: existing?.fulfillmentStatus ?? "manual_pending",
      orderCode: existing?.supplierOrderCode ?? undefined,
    };
  }

  const [product] = await db
    .select({
      supplierProvider: products.supplierProvider,
      supplierProductId: products.supplierProductId,
      supplierProductType: products.supplierProductType,
    })
    .from(products)
    .where(eq(products.id, claimed.product_id))
    .limit(1);

  if (
    !product ||
    product.supplierProvider !== "canboso" ||
    !product.supplierProductId
  ) {
    const msg = "Product is not linked to a Canboso supplier ID";
    await db
      .update(orders)
      .set({
        supplierOrderStatus: "failed",
        supplierError: msg,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, claimed.id));
    return { ok: false, status: "manual_pending", error: msg };
  }

  const productType: CanbosoProductType =
    product.supplierProductType ?? "account";

  try {
    const purchaseRes = await purchaseCanbosoProduct(
      keyInfo.key,
      {
        productId: product.supplierProductId,
        productType,
        quantity: claimed.quantity,
        idempotencyKey: `grenshop-${claimed.id}`,
        supplierInputs: claimed.supplier_inputs,
        fallbackCustomerEmail: claimed.customer_email,
      },
      { fetchImpl: options?.fetchImpl }
    );

    const payload = formatCanbosoDeliveryPayload(purchaseRes);
    const hasAccounts = (purchaseRes.delivery?.accounts?.length ?? 0) > 0;
    const isCompleted =
      purchaseRes.order.status === "completed" || hasAccounts;
    const nextFulfillmentStatus: FulfillmentStatus = isCompleted
      ? "fulfilled"
      : "manual_pending";
    const supplierCostCents =
      purchaseRes.payment.currency === "USD"
        ? Math.round(purchaseRes.payment.amount * 100)
        : null;
    const now = new Date();

    await db
      .update(orders)
      .set({
        supplierProvider: "canboso",
        supplierOrderCode: purchaseRes.order.orderCode,
        supplierOrderStatus: purchaseRes.order.status,
        supplierFulfillmentStatus:
          purchaseRes.order.fulfillmentStatus ?? null,
        supplierCostCents,
        supplierError: null,
        fulfillmentStatus: nextFulfillmentStatus,
        ...(isCompleted
          ? {
              deliveredPayload:
                payload ??
                `Supplier order ${purchaseRes.order.orderCode} completed`,
              fulfilledAt: now,
            }
          : {}),
        updatedAt: now,
      })
      .where(eq(orders.id, claimed.id));

    await db.insert(paymentEvents).values({
      id: crypto.randomUUID(),
      orderId: claimed.id,
      provider: "canboso",
      eventType: isCompleted ? "purchase_fulfilled" : "purchase_submitted",
      externalId: purchaseRes.order.orderCode,
      payload: {
        orderCode: purchaseRes.order.orderCode,
        status: purchaseRes.order.status,
        fulfillmentStatus: purchaseRes.order.fulfillmentStatus ?? null,
        costAmount: purchaseRes.payment.amount,
        costCurrency: purchaseRes.payment.currency,
        accountCount: purchaseRes.delivery?.accounts?.length ?? 0,
      },
    });

    void checkAndNotifyLowCanbosoBalance({
      balanceUsd: purchaseRes.payment.balance,
      currency: purchaseRes.payment.currency,
      reason: `After order ${claimed.order_number}`,
      fetchImpl: options?.fetchImpl,
    }).catch(() => {});

    if (isCompleted && claimed.user_id) {
      const checkoutUrl = `${getPublicAppUrl()}/en/checkout/${claimed.id}`;
      void notifyUserTelegramByUserId(
        claimed.user_id,
        [
          `✅ <b>Order ${escapeTelegramHtml(claimed.order_number)} Delivered</b>`,
          `Item: ${escapeTelegramHtml(purchaseRes.order.productName)} (x${claimed.quantity})`,
          `<a href="${escapeTelegramHtml(checkoutUrl)}">View your delivered item</a>`,
        ].join("\n"),
        { category: "delivery", fetchImpl: options?.fetchImpl }
      ).catch(() => {});
    }

    return {
      ok: true,
      status: nextFulfillmentStatus,
      orderCode: purchaseRes.order.orderCode,
    };
  } catch (error) {
    const is429 = error instanceof CanbosoApiError && error.status === 429;
    const rawMsg =
      error instanceof Error ? error.message : "Canboso purchase failed";
    const sanitizedError = redactCanbosoSecrets(rawMsg).slice(0, 500);

    await db
      .update(orders)
      .set({
        supplierOrderStatus: is429 ? "rate_limited" : "failed",
        supplierError: sanitizedError,
        fulfillmentStatus: "manual_pending",
        updatedAt: new Date(),
      })
      .where(eq(orders.id, claimed.id));

    await db.insert(paymentEvents).values({
      id: crypto.randomUUID(),
      orderId: claimed.id,
      provider: "canboso",
      eventType: "purchase_failed",
      externalId: null,
      payload: {
        error: sanitizedError,
        status: error instanceof CanbosoApiError ? error.status : null,
        code: error instanceof CanbosoApiError ? error.code : null,
      },
    });

    const adminUrl = `${getPublicAppUrl()}/en/admin`;
    void notifyAdminsTelegram(
      [
        `🚨 <b>Canboso Fulfillment Failed</b>`,
        `Order: <code>${escapeTelegramHtml(claimed.order_number)}</code> (x${claimed.quantity})`,
        `Error: ${escapeTelegramHtml(sanitizedError)}`,
        `<a href="${escapeTelegramHtml(adminUrl)}">Review in Admin Queue</a>`,
      ].join("\n"),
      { category: "supplier_error", fetchImpl: options?.fetchImpl }
    ).catch(() => {});

    if (error instanceof CanbosoApiError && error.balanceInfo) {
      void checkAndNotifyLowCanbosoBalance({
        balanceUsd: error.balanceInfo.balance,
        currency: error.balanceInfo.currency,
        reason: `Insufficient balance on ${claimed.order_number}`,
        fetchImpl: options?.fetchImpl,
      }).catch(() => {});
    }

    return {
      ok: false,
      status: "manual_pending",
      error: sanitizedError,
    };
  }
}

export async function syncCanbosoOrderStatus(
  orderId: string,
  options?: {
    force?: boolean;
    fetchImpl?: typeof fetch;
  }
): Promise<{
  ok: boolean;
  updated?: boolean;
  skipped?: boolean;
  status?: string | null;
  fulfillmentStatus?: FulfillmentStatus;
  error?: string;
}> {
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (
    !order ||
    order.supplierProvider !== "canboso" ||
    !order.supplierOrderCode ||
    order.fulfillmentStatus === "fulfilled"
  ) {
    return {
      ok: false,
      skipped: true,
      fulfillmentStatus: order?.fulfillmentStatus,
    };
  }

  const config = await getCatalogFeedConfig();
  const keyInfo = resolveCanbosoKey(config);
  if (!keyInfo.key) {
    return { ok: false, error: "Canboso API key is not configured" };
  }

  try {
    const remote = await fetchCanbosoOrderByCode(
      keyInfo.key,
      order.supplierOrderCode,
      {
        force: options?.force,
        fetchImpl: options?.fetchImpl,
      }
    );

    if (!remote) {
      return { ok: true, updated: false, fulfillmentStatus: order.fulfillmentStatus };
    }

    const now = new Date();
    if (remote.status === "completed") {
      const targetDetails = [
        `Order completed by supplier (${order.supplierOrderCode})`,
        order.supplierInputs?.customerEmail
          ? `Target Email: ${order.supplierInputs.customerEmail}`
          : null,
        order.supplierInputs?.slotMonths
          ? `Duration: ${order.supplierInputs.slotMonths} month(s)`
          : null,
        order.supplierInputs?.customerAccounts?.length
          ? `Accounts: ${order.supplierInputs.customerAccounts.join(", ")}`
          : null,
      ]
        .filter(Boolean)
        .join("\n");

      const fulfilledAt = remote.deliveredAt
        ? new Date(remote.deliveredAt)
        : now;

      await db
        .update(orders)
        .set({
          supplierOrderStatus: remote.status,
          supplierError: null,
          fulfillmentStatus: "fulfilled",
          deliveredPayload: order.deliveredPayload ?? targetDetails,
          fulfilledAt,
          updatedAt: now,
        })
        .where(eq(orders.id, order.id));

      await db.insert(paymentEvents).values({
        id: crypto.randomUUID(),
        orderId: order.id,
        provider: "canboso",
        eventType: "order_synced_completed",
        externalId: order.supplierOrderCode,
        payload: {
          orderCode: order.supplierOrderCode,
          status: remote.status,
          deliveredAt: remote.deliveredAt,
        },
      });

      if (order.userId) {
        const checkoutUrl = `${getPublicAppUrl()}/en/checkout/${order.id}`;
        void notifyUserTelegramByUserId(
          order.userId,
          [
            `✅ <b>Order ${escapeTelegramHtml(order.orderNumber)} Completed</b>`,
            `Supplier order <code>${escapeTelegramHtml(order.supplierOrderCode)}</code> is ready.`,
            `<a href="${escapeTelegramHtml(checkoutUrl)}">View order details</a>`,
          ].join("\n"),
          { category: "delivery", fetchImpl: options?.fetchImpl }
        ).catch(() => {});
      }

      return {
        ok: true,
        updated: true,
        status: remote.status,
        fulfillmentStatus: "fulfilled",
      };
    }

    await db
      .update(orders)
      .set({
        supplierOrderStatus: remote.status ?? order.supplierOrderStatus,
        updatedAt: now,
      })
      .where(eq(orders.id, order.id));

    return {
      ok: true,
      updated: remote.status !== order.supplierOrderStatus,
      status: remote.status,
      fulfillmentStatus: order.fulfillmentStatus,
    };
  } catch (error) {
    const rawMsg =
      error instanceof Error ? error.message : "Failed to sync supplier order";
    return {
      ok: false,
      error: redactCanbosoSecrets(rawMsg).slice(0, 500),
      fulfillmentStatus: order.fulfillmentStatus,
    };
  }
}
