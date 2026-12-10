import { asc, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { products } from "@/db/schema";
import { getServerSession } from "@/lib/auth";

const PatchCatalogSchema = z.object({
  productId: z.string().min(1),
  active: z.boolean().optional(),
  priceCents: z.number().int().positive().max(10000000).optional(),
  featured: z.boolean().optional(),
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
    const parsed = PatchCatalogSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid product update payload" },
        { status: 400 }
      );
    }

    const { productId, active, priceCents, featured } = parsed.data;
    const updates: Partial<typeof products.$inferInsert> = {};
    if (active !== undefined) updates.active = active;
    if (priceCents !== undefined) updates.priceCents = priceCents;
    if (featured !== undefined) updates.featured = featured;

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
