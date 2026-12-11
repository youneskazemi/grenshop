import { desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { orders, products } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import { syncCanbosoOrderStatus } from "@/lib/fulfillment/canboso";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const syncOpen = new URL(request.url).searchParams.get("sync") === "1";

  let rows = await db
    .select({
      order: orders,
      productTitleEn: products.titleEn,
      productTitlePt: products.titlePt,
      productSlug: products.slug,
      fulfillmentMode: products.fulfillmentMode,
    })
    .from(orders)
    .innerJoin(products, eq(orders.productId, products.id))
    .where(eq(orders.userId, session.user.id))
    .orderBy(desc(orders.createdAt))
    .limit(30);

  if (syncOpen) {
    const openCanboso = rows.filter(
      (r) =>
        r.order.supplierProvider === "canboso" &&
        r.order.supplierOrderCode &&
        r.order.fulfillmentStatus === "manual_pending"
    );
    if (openCanboso.length > 0) {
      await Promise.all(
        openCanboso
          .slice(0, 5)
          .map((r) => syncCanbosoOrderStatus(r.order.id).catch(() => null))
      );
      rows = await db
        .select({
          order: orders,
          productTitleEn: products.titleEn,
          productTitlePt: products.titlePt,
          productSlug: products.slug,
          fulfillmentMode: products.fulfillmentMode,
        })
        .from(orders)
        .innerJoin(products, eq(orders.productId, products.id))
        .where(eq(orders.userId, session.user.id))
        .orderBy(desc(orders.createdAt))
        .limit(30);
    }
  }

  return NextResponse.json({
    orders: rows.map((r) => ({
      id: r.order.id,
      orderNumber: r.order.orderNumber,
      productId: r.order.productId,
      productSlug: r.productSlug,
      productTitleEn: r.productTitleEn,
      productTitlePt: r.productTitlePt,
      fulfillmentMode: r.fulfillmentMode,
      quantity: r.order.quantity,
      totalPriceCents: r.order.totalPriceCents,
      currency: r.order.currency,
      network: r.order.network,
      paymentProvider: r.order.paymentProvider,
      payAddress: r.order.payAddress,
      payAmount: r.order.payAmount,
      paymentStatus: r.order.paymentStatus,
      fulfillmentStatus: r.order.fulfillmentStatus,
      deliveredPayload: r.order.deliveredPayload,
      supplierOrderStatus: r.order.supplierOrderStatus,
      expiresAt: r.order.expiresAt.toISOString(),
      createdAt: r.order.createdAt.toISOString(),
    })),
  });
}
