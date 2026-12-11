import crypto from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { codeInventory, products } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import { dispatchStockAlertEvents } from "@/lib/telegram/stock-alerts";

const AddInventorySchema = z.object({
  productId: z.string().min(1),
  codesText: z.string().min(1),
});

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
      productId: products.id,
      slug: products.slug,
      titleEn: products.titleEn,
      fulfillmentMode: products.fulfillmentMode,
      supplierProvider: products.supplierProvider,
      priceCents: products.priceCents,
      availableCount: sql<number>`coalesce(sum(case when ${codeInventory.status} = 'available' then 1 else 0 end), 0)::int`,
      deliveredCount: sql<number>`coalesce(sum(case when ${codeInventory.status} = 'delivered' then 1 else 0 end), 0)::int`,
    })
    .from(products)
    .leftJoin(codeInventory, eq(codeInventory.productId, products.id))
    .groupBy(products.id)
    .orderBy(asc(products.titleEn));

  return NextResponse.json({ inventory: rows });
}

export async function POST(request: NextRequest) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = AddInventorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "productId and codesText are required" },
        { status: 400 }
      );
    }

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, parsed.data.productId))
      .limit(1);

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    const codes = parsed.data.codesText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (codes.length === 0) {
      return NextResponse.json(
        { error: "Provide at least one non-empty code line" },
        { status: 400 }
      );
    }

    const [beforeRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(codeInventory)
      .where(
        and(
          eq(codeInventory.productId, product.id),
          eq(codeInventory.status, "available")
        )
      );
    const beforeAvailable = beforeRow?.count ?? 0;

    await db.insert(codeInventory).values(
      codes.map((codeValue) => ({
        id: crypto.randomUUID(),
        productId: product.id,
        codeValue,
        status: "available" as const,
      }))
    );

    if (product.active) {
      void dispatchStockAlertEvents([
        {
          kind: beforeAvailable <= 0 ? "back_in_stock" : "restocked",
          productId: product.id,
          slug: product.slug,
          titleEn: product.titleEn,
          titlePt: product.titlePt,
          priceCents: product.priceCents,
          added: codes.length,
          currentStock: beforeAvailable + codes.length,
        },
      ]).catch(() => {});
    }

    return NextResponse.json({ ok: true, added: codes.length }, { status: 201 });
  } catch (error) {
    console.error("POST /api/admin/inventory error:", error);
    return NextResponse.json(
      { error: "Failed to add codes" },
      { status: 500 }
    );
  }
}
