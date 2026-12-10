import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { orders, products } from "@/db/schema";
import { getServerSession } from "@/lib/auth";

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

    const session = await getServerSession();
    const isAdmin = session?.user?.role === "admin";
    const isOwner =
      Boolean(session?.user?.id) && row.order.userId === session?.user?.id;
    const isEmailMatch =
      Boolean(emailParam) &&
      row.order.customerEmail.toLowerCase() === emailParam;

    const canRevealPayload = isAdmin || isOwner || isEmailMatch;

    return NextResponse.json({
      order: {
        ...row.order,
        deliveredPayload: canRevealPayload ? row.order.deliveredPayload : null,
      },
      product: row.product,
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
