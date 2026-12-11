import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { codeInventory, products } from "@/db/schema";
import {
  applyBulkCatalogUpdate,
  BulkPatchCatalogSchema,
  SinglePatchCatalogSchema,
} from "@/lib/admin-catalog";
import { getServerSession } from "@/lib/auth";
import {
  dispatchStockAlertEvents,
  type StockAlertEvent,
} from "@/lib/telegram/stock-alerts";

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

      let inactiveIdsBeforeBulk: string[] = [];
      if (parsedBulk.data.active === true) {
        const prevRows = await db
          .select({ id: products.id, active: products.active })
          .from(products)
          .where(inArray(products.id, parsedBulk.data.productIds));
        inactiveIdsBeforeBulk = prevRows
          .filter((r) => !r.active)
          .map((r) => r.id);
      }

      const result = await applyBulkCatalogUpdate(parsedBulk.data);

      if (parsedBulk.data.active === true && inactiveIdsBeforeBulk.length > 0) {
        const activatedRows = await db
          .select()
          .from(products)
          .where(
            and(
              inArray(products.id, inactiveIdsBeforeBulk),
              eq(products.active, true)
            )
          );
        const events: StockAlertEvent[] = activatedRows
          .filter((p) => p.externalStock === null || p.externalStock > 0)
          .map((p) => ({
            kind: "new_product",
            productId: p.id,
            slug: p.slug,
            titleEn: p.titleEn,
            titlePt: p.titlePt,
            priceCents: p.priceCents,
            added: p.externalStock,
            currentStock: p.externalStock,
          }));
        if (events.length > 0) {
          void dispatchStockAlertEvents(events).catch(() => {});
        }
      }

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

    let wasInactive = false;
    if (active === true) {
      const [before] = await db
        .select({ active: products.active })
        .from(products)
        .where(eq(products.id, productId))
        .limit(1);
      wasInactive = Boolean(before && !before.active);
    }

    const [updated] = await db
      .update(products)
      .set(updates)
      .where(eq(products.id, productId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    if (wasInactive && updated.active) {
      let currentStock: number | null = updated.externalStock;
      if (
        updated.supplierProvider !== "canboso" &&
        updated.fulfillmentMode === "instant_code" &&
        currentStock === null
      ) {
        const [inv] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(codeInventory)
          .where(
            and(
              eq(codeInventory.productId, updated.id),
              eq(codeInventory.status, "available")
            )
          );
        currentStock = inv?.count ?? 0;
      }

      if (currentStock === null || currentStock > 0) {
        void dispatchStockAlertEvents([
          {
            kind: "new_product",
            productId: updated.id,
            slug: updated.slug,
            titleEn: updated.titleEn,
            titlePt: updated.titlePt,
            priceCents: updated.priceCents,
            added: currentStock,
            currentStock,
          },
        ]).catch(() => {});
      }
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
