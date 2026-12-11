import { asc, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { products } from "@/db/schema";
import {
  applyBulkCatalogUpdate,
  BulkPatchCatalogSchema,
  SinglePatchCatalogSchema,
} from "@/lib/admin-catalog";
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
    .select()
    .from(products)
    .orderBy(desc(products.active), asc(products.titleEn));

  return NextResponse.json({ products: rows });
}

export async function PATCH(request: NextRequest) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await request.json();

    if (body && typeof body === "object" && "productIds" in body) {
      const parsedBulk = BulkPatchCatalogSchema.safeParse(body);
      if (!parsedBulk.success) {
        return NextResponse.json(
          { error: "Invalid bulk product update payload" },
          { status: 400 }
        );
      }

      const {
        active,
        featured,
        category,
        fulfillmentMode,
        priceAction,
        priceLocked,
        imageUrl,
      } = parsedBulk.data;
      if (
        active === undefined &&
        featured === undefined &&
        category === undefined &&
        fulfillmentMode === undefined &&
        priceAction === undefined &&
        priceLocked === undefined &&
        imageUrl === undefined
      ) {
        return NextResponse.json(
          { error: "No fields provided to update" },
          { status: 400 }
        );
      }

      const result = await applyBulkCatalogUpdate(parsedBulk.data);
      return NextResponse.json({
        ok: true,
        updatedCount: result.updatedCount,
        updatedIds: result.updatedIds,
      });
    }

    const parsed = SinglePatchCatalogSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid product update payload" },
        { status: 400 }
      );
    }

    const {
      productId,
      active,
      priceCents,
      priceLocked,
      featured,
      category,
      fulfillmentMode,
      imageUrl,
    } = parsed.data;
    const updates: Partial<typeof products.$inferInsert> = {};
    if (active !== undefined) updates.active = active;
    if (priceCents !== undefined) {
      updates.priceCents = priceCents;
      if (priceLocked === undefined) updates.priceLocked = true;
    }
    if (priceLocked !== undefined) updates.priceLocked = priceLocked;
    if (featured !== undefined) updates.featured = featured;
    if (category !== undefined) updates.category = category;
    if (fulfillmentMode !== undefined) updates.fulfillmentMode = fulfillmentMode;
    if (imageUrl !== undefined) updates.imageUrl = imageUrl;

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "No fields provided to update" },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(products)
      .set(updates)
      .where(eq(products.id, productId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, product: updated });
  } catch (error) {
    console.error("PATCH /api/admin/catalog error:", error);
    return NextResponse.json(
      { error: "Failed to update product" },
      { status: 500 }
    );
  }
}
