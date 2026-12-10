import crypto from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  codeInventory,
  orders,
  paymentEvents,
  products,
  type FulfillmentStatus,
  type PaymentStatus,
} from "@/db/schema";
import type { WebhookEvent } from "@/lib/payments/types";

const SETTLED_PAYMENT_STATUSES = new Set<PaymentStatus>([
  "confirmed",
  "overpaid",
]);

export interface ProcessWebhookResult {
  found: boolean;
  alreadyFulfilled: boolean;
  orderId?: string;
  paymentStatus?: PaymentStatus;
  fulfillmentStatus?: FulfillmentStatus;
  claimedCodesCount?: number;
}

export async function processPaymentWebhookEvent(
  event: WebhookEvent
): Promise<ProcessWebhookResult> {
  return db.transaction(async (tx) => {
    const orderRowResult = event.orderId
      ? await tx.execute<{
          id: string;
          product_id: string;
          quantity: number;
          payment_status: PaymentStatus;
          fulfillment_status: FulfillmentStatus;
          paid_at: Date | null;
        }>(
          sql`SELECT id, product_id, quantity, payment_status, fulfillment_status, paid_at
              FROM orders
              WHERE id = ${event.orderId}
              FOR UPDATE`
        )
      : event.providerPaymentId
        ? await tx.execute<{
            id: string;
            product_id: string;
            quantity: number;
            payment_status: PaymentStatus;
            fulfillment_status: FulfillmentStatus;
            paid_at: Date | null;
          }>(
            sql`SELECT id, product_id, quantity, payment_status, fulfillment_status, paid_at
                FROM orders
                WHERE provider_payment_id = ${event.providerPaymentId}
                FOR UPDATE`
          )
        : null;

    const lockedOrder = orderRowResult?.rows[0];
    if (!lockedOrder) {
      return { found: false, alreadyFulfilled: false };
    }

    await tx.insert(paymentEvents).values({
      id: crypto.randomUUID(),
      orderId: lockedOrder.id,
      provider: event.provider,
      eventType: event.status,
      externalId: event.externalEventId ?? null,
      payload: event.rawPayload,
    });

    const wasSettled = SETTLED_PAYMENT_STATUSES.has(lockedOrder.payment_status);
    const nextPaymentStatus =
      wasSettled && !SETTLED_PAYMENT_STATUSES.has(event.status)
        ? lockedOrder.payment_status
        : event.status;

    if (lockedOrder.fulfillment_status === "fulfilled") {
      await tx
        .update(orders)
        .set({
          paymentStatus: nextPaymentStatus,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, lockedOrder.id));

      return {
        found: true,
        alreadyFulfilled: true,
        orderId: lockedOrder.id,
        paymentStatus: nextPaymentStatus,
        fulfillmentStatus: lockedOrder.fulfillment_status,
        claimedCodesCount: 0,
      };
    }

    let nextFulfillmentStatus: FulfillmentStatus =
      lockedOrder.fulfillment_status;
    let deliveredPayload: string | undefined;
    let fulfilledAt: Date | undefined;
    let claimedCodesCount = 0;
    const now = new Date();
    const paidAt =
      lockedOrder.paid_at ??
      (SETTLED_PAYMENT_STATUSES.has(nextPaymentStatus) ? now : null);

    if (
      SETTLED_PAYMENT_STATUSES.has(nextPaymentStatus) &&
      lockedOrder.fulfillment_status === "unfulfilled"
    ) {
      const [product] = await tx
        .select()
        .from(products)
        .where(eq(products.id, lockedOrder.product_id))
        .limit(1);

      if (product?.fulfillmentMode === "instant_code") {
        const availableRows = await tx.execute<{
          id: string;
          code_value: string;
        }>(
          sql`SELECT id, code_value
              FROM code_inventory
              WHERE product_id = ${lockedOrder.product_id}
                AND status = 'available'
              ORDER BY created_at ASC
              LIMIT ${lockedOrder.quantity}
              FOR UPDATE SKIP LOCKED`
        );

        if (availableRows.rows.length === lockedOrder.quantity) {
          const ids = availableRows.rows.map((r) => r.id);
          await tx
            .update(codeInventory)
            .set({
              status: "delivered",
              orderId: lockedOrder.id,
              deliveredAt: now,
            })
            .where(inArray(codeInventory.id, ids));

          deliveredPayload = availableRows.rows
            .map((r) => r.code_value)
            .join("\n");
          nextFulfillmentStatus = "fulfilled";
          fulfilledAt = now;
          claimedCodesCount = ids.length;
        } else {
          // Paid order with depleted instant stock routes to manual review rather than failing.
          nextFulfillmentStatus = "manual_pending";
        }
      } else {
        nextFulfillmentStatus = "manual_pending";
      }
    }

    await tx
      .update(orders)
      .set({
        paymentStatus: nextPaymentStatus,
        fulfillmentStatus: nextFulfillmentStatus,
        paidAt,
        ...(deliveredPayload !== undefined ? { deliveredPayload } : {}),
        ...(fulfilledAt !== undefined ? { fulfilledAt } : {}),
        updatedAt: now,
      })
      .where(eq(orders.id, lockedOrder.id));

    return {
      found: true,
      alreadyFulfilled: false,
      orderId: lockedOrder.id,
      paymentStatus: nextPaymentStatus,
      fulfillmentStatus: nextFulfillmentStatus,
      claimedCodesCount,
    };
  });
}

export async function manualFulfillOrder(
  orderId: string,
  payload: string,
  adminUserId: string
): Promise<{ ok: boolean; reason?: string }> {
  const trimmed = payload.trim();
  if (!trimmed) {
    return { ok: false, reason: "Delivery payload cannot be empty" };
  }

  return db.transaction(async (tx) => {
    const locked = await tx.execute<{
      id: string;
      payment_status: PaymentStatus;
      fulfillment_status: FulfillmentStatus;
    }>(
      sql`SELECT id, payment_status, fulfillment_status
          FROM orders
          WHERE id = ${orderId}
          FOR UPDATE`
    );

    const order = locked.rows[0];
    if (!order) {
      return { ok: false, reason: "Order not found" };
    }
    if (!SETTLED_PAYMENT_STATUSES.has(order.payment_status)) {
      return { ok: false, reason: "Order payment is not confirmed yet" };
    }

    const now = new Date();
    await tx
      .update(orders)
      .set({
        deliveredPayload: trimmed,
        fulfillmentStatus: "fulfilled",
        fulfilledAt: now,
        updatedAt: now,
      })
      .where(eq(orders.id, orderId));

    await tx.insert(paymentEvents).values({
      id: crypto.randomUUID(),
      orderId,
      provider: "admin",
      eventType: "manual_fulfilled",
      externalId: adminUserId,
      payload: { adminUserId, fulfilledAt: now.toISOString() },
    });

    return { ok: true };
  });
}
