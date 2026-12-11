import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { db } from "@/db";
import { orders, products } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import { syncCanbosoOrderStatus } from "@/lib/fulfillment/canboso";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const emailParam = searchParams.get("email")?.trim().toLowerCase();

    const [row] = await db
      .select({
        order: orders,
        product: {
          id: products.id,
          slug: products.slug,
          titleEn: products.titleEn,
          titlePt: products.titlePt,
          region: products.region,
          denomination: products.denomination,
          fulfillmentMode: products.fulfillmentMode,
          deliveryEstimateEn: products.deliveryEstimateEn,
          deliveryEstimatePt: products.deliveryEstimatePt,
        },
      })
      .from(orders)
      .innerJoin(products, eq(orders.productId, products.id))
      .where(eq(orders.id, id))
      .limit(1);

    if (!row) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    let currentOrder = row.order;
    if (
      currentOrder.supplierProvider === "canboso" &&
      currentOrder.supplierOrderCode &&
      currentOrder.fulfillmentStatus === "manual_pending"
    ) {
      const syncRes = await syncCanbosoOrderStatus(currentOrder.id).catch(
        () => null
      );
      if (syncRes?.updated) {
        const [refreshed] = await db
          .select()
          .from(orders)
          .where(eq(orders.id, currentOrder.id))
          .limit(1);
        if (refreshed) {
          currentOrder = refreshed;
        }
      }
    }

    const session = await getServerSession();
    const isAdmin = session?.user?.role === "admin";
    const isOwner =
      Boolean(session?.user?.id) && currentOrder.userId === session?.user?.id;
    const isEmailMatch =
      Boolean(emailParam) &&
      currentOrder.customerEmail.toLowerCase() === emailParam;

    const canRevealPayload = isAdmin || isOwner || isEmailMatch;

    const qrSvg =
      currentOrder.paymentStatus === "pending" &&
      currentOrder.paymentProvider !== "wallet" &&
      currentOrder.payAddress
        ? await QRCode.toString(currentOrder.payAddress, {
            type: "svg",
            margin: 1,
            color: { dark: "#111827", light: "#FFFFFF" },
          })
        : null;

    return NextResponse.json({
      order: {
        ...currentOrder,
        deliveredPayload: canRevealPayload ? currentOrder.deliveredPayload : null,
      },
      product: row.product,
      qrSvg,
      authorizedForPayload: canRevealPayload,
    });
  } catch (error) {
    console.error("GET /api/orders/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to fetch order" },
      { status: 500 }
    );
  }
}
