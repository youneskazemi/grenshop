import { inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { products } from "@/db/schema";
import { isSafeImageUrl } from "@/lib/product-catalog-meta";

export { isSafeImageUrl };

export const ProductCategoryEnum = z.enum([
  "gift_cards",
  "software_licenses",
  "topup_vouchers",
]);

export const FulfillmentModeEnum = z.enum(["instant_code", "manual_queue"]);

export const PriceActionSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("set_cents"),
    valueCents: z.number().int().positive().max(10_000_000),
  }),
  z.object({
    mode: z.literal("adjust_percent"),
    percent: z
      .number()
      .finite()
      .min(-95)
      .max(1000)
      .refine((n) => n !== 0, "Percent cannot be 0"),
  }),
  z.object({
    mode: z.literal("adjust_cents"),
    deltaCents: z
      .number()
      .int()
      .min(-10_000_000)
      .max(10_000_000)
      .refine((n) => n !== 0, "Delta cannot be 0"),
  }),
]);

export const SafeImageUrlSchema = z
  .union([z.string(), z.null()])
  .transform((val) => {
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed === "" ? null : trimmed;
  })
  .refine((val) => val === null || isSafeImageUrl(val), {
    message: "Image URL must be an https:// URL or a relative / path",
  });

export const SinglePatchCatalogSchema = z.object({
  productId: z.string().min(1),
  active: z.boolean().optional(),
  priceCents: z.number().int().positive().max(10_000_000).optional(),
  priceLocked: z.boolean().optional(),
  featured: z.boolean().optional(),
  category: ProductCategoryEnum.optional(),
  fulfillmentMode: FulfillmentModeEnum.optional(),
  imageUrl: SafeImageUrlSchema.optional(),
});

export const BulkPatchCatalogSchema = z.object({
  productIds: z.array(z.string().min(1)).min(1).max(500),
  active: z.boolean().optional(),
  featured: z.boolean().optional(),
  category: ProductCategoryEnum.optional(),
  fulfillmentMode: FulfillmentModeEnum.optional(),
  priceAction: PriceActionSchema.optional(),
  priceLocked: z.boolean().optional(),
  imageUrl: SafeImageUrlSchema.optional(),
});

export type BulkPatchCatalogInput = z.infer<typeof BulkPatchCatalogSchema>;

export async function applyBulkCatalogUpdate(
  input: BulkPatchCatalogInput
): Promise<{ updatedCount: number; updatedIds: string[] }> {
  const uniqueIds = Array.from(new Set(input.productIds));
  const updates: Record<string, unknown> = {};

  if (input.active !== undefined) updates.active = input.active;
  if (input.featured !== undefined) updates.featured = input.featured;
  if (input.category !== undefined) updates.category = input.category;
  if (input.fulfillmentMode !== undefined) {
    updates.fulfillmentMode = input.fulfillmentMode;
  }
  if (input.imageUrl !== undefined) {
    updates.imageUrl = input.imageUrl;
  }

  if (input.priceLocked !== undefined) {
    updates.priceLocked = input.priceLocked;
  }

  if (input.priceAction) {
    if (input.priceLocked === undefined) {
      updates.priceLocked = true;
    }
    if (input.priceAction.mode === "set_cents") {
      updates.priceCents = input.priceAction.valueCents;
    } else if (input.priceAction.mode === "adjust_percent") {
      const pct = String(input.priceAction.percent);
      updates.priceCents = sql<number>`greatest(1, least(10000000, round((${products.priceCents}::numeric * (100::numeric + ${pct}::numeric)) / 100)::int))`;
    } else if (input.priceAction.mode === "adjust_cents") {
      const delta = input.priceAction.deltaCents;
      updates.priceCents = sql<number>`greatest(1, least(10000000, ${products.priceCents} + ${delta}))`;
    }
  }

  if (Object.keys(updates).length === 0) {
    throw new Error("No fields provided to update");
  }

  const updated = await db
    .update(products)
    .set(updates as Partial<typeof products.$inferInsert>)
    .where(inArray(products.id, uniqueIds))
    .returning({ id: products.id });

  return {
    updatedCount: updated.length,
    updatedIds: updated.map((r) => r.id),
  };
}
