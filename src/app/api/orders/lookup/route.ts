import { and, desc, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { orders, products } from "@/db/schema";
import { getServerSession } from "@/lib/auth";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const orderNumber = searchParams.get("orderNumber")?.trim().toUpperCase();
    const email = searchParams.get("email")?.trim().toLowerCase();

    if (orderNumber && email) {
      const [match] = await db
        .select({
          order: orders,
          product: {
            slug: products.slug,
            titleEn: products.titleEn,
            titlePt: products.titlePt,
            denomination: products.denomination,
            region: products.region,
            fulfillmentMode: products.fulfillmentMode,
          },
        })
        .from(orders)
        .innerJoin(products, eq(orders.productId, products.id))
        .where(
          and(
            sql`upper(${orders.orderNumber}) = ${orderNumber}`,
            sql`lower(${orders.customerEmail}) = ${email}`
          )
        )
        .limit(1);

      if (!match) {
        return NextResponse.json(
          { error: "No matching order found for that order number and email" },
          { status: 404 }
        );
      }

      return NextResponse.json({
        orders: [{ ...match.order, product: match.product }],
      });
    }

    const session = await getServerSession();
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Sign in or provide both orderNumber and email" },
        { status: 401 }
      );
    }

    const userOrders = await db
      .select({
        order: orders,
        product: {
          slug: products.slug,
          titleEn: products.titleEn,
          titlePt: products.titlePt,
          denomination: products.denomination,
          region: products.region,
          fulfillmentMode: products.fulfillmentMode,
        },
      })
      .from(orders)
      .innerJoin(products, eq(orders.productId, products.id))
      .where(eq(orders.userId, session.user.id))
      .orderBy(desc(orders.createdAt))
      .limit(50);

    return NextResponse.json({
      orders: userOrders.map((row) => ({ ...row.order, product: row.product })),
    });
  } catch (error) {
    console.error("GET /api/orders/lookup error:", error);
    return NextResponse.json(
      { error: "Failed to lookup orders" },
      { status: 500 }
    );
  }
}
