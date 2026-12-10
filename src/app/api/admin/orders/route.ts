import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { orders, products } from "@/db/schema";
import { getServerSession } from "@/lib/auth";

export async function GET() {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rows = await db
    .select({
      order: orders,
      productTitleEn: products.titleEn,
      fulfillmentMode: products.fulfillmentMode,
    })
    .from(orders)
    .innerJoin(products, eq(orders.productId, products.id))
    .orderBy(desc(orders.createdAt))
    .limit(100);

  return NextResponse.json({
    orders: rows.map((r) => ({
      ...r.order,
      productTitleEn: r.productTitleEn,
      fulfillmentMode: r.fulfillmentMode,
    })),
  });
}
