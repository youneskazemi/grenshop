import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  codeInventory,
  products,
  type CanbosoProductType,
  type FulfillmentMode,
  type ProductCategory,
  type SupplierPurchaseRequirements,
} from "@/db/schema";
import { triggerBackgroundCatalogSyncIfStale } from "@/lib/catalog-sync";
import { classifyProduct } from "@/lib/product-catalog-meta";

export interface ProductWithStock {
  id: string;
  slug: string;
  category: ProductCategory;
  titleEn: string;
  titlePt: string;
  summaryEn: string;
  summaryPt: string;
  descriptionEn: string;
  descriptionPt: string;
  region: string;
  denomination: string;
  priceCents: number;
  fulfillmentMode: FulfillmentMode;
  deliveryEstimateEn: string;
  deliveryEstimatePt: string;
  active: boolean;
  featured: boolean;
  imageUrl: string | null;
  supplierSold: number | null;
  availableStock: number | null;
  supplierProvider: string | null;
  supplierProductId: string | null;
  supplierProductType: CanbosoProductType | null;
  supplierPriceCents: number | null;
  priceLocked: boolean;
  purchaseRequirements: SupplierPurchaseRequirements | null;
}

export async function listProductsWithStock(filters?: {
  category?: string;
  fulfillment?: string;
  q?: string;
}): Promise<ProductWithStock[]> {
  void triggerBackgroundCatalogSyncIfStale();
  const conditions = [eq(products.active, true)];

  if (
    filters?.category === "gift_cards" ||
    filters?.category === "software_licenses" ||
    filters?.category === "topup_vouchers"
  ) {
    conditions.push(eq(products.category, filters.category));
  }

  if (
    filters?.fulfillment === "instant_code" ||
    filters?.fulfillment === "manual_queue"
  ) {
    conditions.push(eq(products.fulfillmentMode, filters.fulfillment));
  }

  const queryText = filters?.q?.trim();
  if (queryText) {
    const pattern = `%${queryText}%`;
    const searchCond = or(
      ilike(products.titleEn, pattern),
      ilike(products.titlePt, pattern),
      ilike(products.summaryEn, pattern),
      ilike(products.summaryPt, pattern),
      ilike(products.region, pattern)
    );
    if (searchCond) conditions.push(searchCond);
  }

  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      category: products.category,
      titleEn: products.titleEn,
      titlePt: products.titlePt,
      summaryEn: products.summaryEn,
      summaryPt: products.summaryPt,
      descriptionEn: products.descriptionEn,
      descriptionPt: products.descriptionPt,
      region: products.region,
      denomination: products.denomination,
      priceCents: products.priceCents,
      fulfillmentMode: products.fulfillmentMode,
      deliveryEstimateEn: products.deliveryEstimateEn,
      deliveryEstimatePt: products.deliveryEstimatePt,
      active: products.active,
      featured: products.featured,
      imageUrl: products.imageUrl,
      supplierSold: products.supplierSold,
      externalStock: products.externalStock,
      supplierProvider: products.supplierProvider,
      supplierProductId: products.supplierProductId,
      supplierProductType: products.supplierProductType,
      supplierPriceCents: products.supplierPriceCents,
      priceLocked: products.priceLocked,
      purchaseRequirements: products.purchaseRequirements,
      availableCount: sql<number>`coalesce(sum(case when ${codeInventory.status} = 'available' then 1 else 0 end), 0)::int`,
    })
    .from(products)
    .leftJoin(codeInventory, eq(codeInventory.productId, products.id))
    .where(and(...conditions))
    .groupBy(products.id)
    .orderBy(desc(products.featured), asc(products.priceCents));

  return rows.map(({ availableCount, externalStock, ...rest }) => ({
    ...rest,
    availableStock:
      rest.supplierProvider === "canboso"
        ? externalStock
        : rest.fulfillmentMode === "instant_code"
          ? availableCount
          : externalStock,
  }));
}

export async function getProductBySlugWithStock(
  slug: string
): Promise<ProductWithStock | null> {
  void triggerBackgroundCatalogSyncIfStale();
  const [row] = await db
    .select({
      id: products.id,
      slug: products.slug,
      category: products.category,
      titleEn: products.titleEn,
      titlePt: products.titlePt,
      summaryEn: products.summaryEn,
      summaryPt: products.summaryPt,
      descriptionEn: products.descriptionEn,
      descriptionPt: products.descriptionPt,
      region: products.region,
      denomination: products.denomination,
      priceCents: products.priceCents,
      fulfillmentMode: products.fulfillmentMode,
      deliveryEstimateEn: products.deliveryEstimateEn,
      deliveryEstimatePt: products.deliveryEstimatePt,
      active: products.active,
      featured: products.featured,
      imageUrl: products.imageUrl,
      supplierSold: products.supplierSold,
      externalStock: products.externalStock,
      supplierProvider: products.supplierProvider,
      supplierProductId: products.supplierProductId,
      supplierProductType: products.supplierProductType,
      supplierPriceCents: products.supplierPriceCents,
      priceLocked: products.priceLocked,
      purchaseRequirements: products.purchaseRequirements,
      availableCount: sql<number>`coalesce(sum(case when ${codeInventory.status} = 'available' then 1 else 0 end), 0)::int`,
    })
    .from(products)
    .leftJoin(codeInventory, eq(codeInventory.productId, products.id))
    .where(and(eq(products.slug, slug), eq(products.active, true)))
    .groupBy(products.id)
    .limit(1);

  if (!row) return null;
  const { availableCount, externalStock, ...rest } = row;
  return {
    ...rest,
    availableStock:
      rest.supplierProvider === "canboso"
        ? externalStock
        : rest.fulfillmentMode === "instant_code"
          ? availableCount
          : externalStock,
  };
}

export async function getProductByIdWithStock(
  id: string
): Promise<ProductWithStock | null> {
  void triggerBackgroundCatalogSyncIfStale();
  const [row] = await db
    .select({
      id: products.id,
      slug: products.slug,
      category: products.category,
      titleEn: products.titleEn,
      titlePt: products.titlePt,
      summaryEn: products.summaryEn,
      summaryPt: products.summaryPt,
      descriptionEn: products.descriptionEn,
      descriptionPt: products.descriptionPt,
      region: products.region,
      denomination: products.denomination,
      priceCents: products.priceCents,
      fulfillmentMode: products.fulfillmentMode,
      deliveryEstimateEn: products.deliveryEstimateEn,
      deliveryEstimatePt: products.deliveryEstimatePt,
      active: products.active,
      featured: products.featured,
      imageUrl: products.imageUrl,
      supplierSold: products.supplierSold,
      externalStock: products.externalStock,
      supplierProvider: products.supplierProvider,
      supplierProductId: products.supplierProductId,
      supplierProductType: products.supplierProductType,
      supplierPriceCents: products.supplierPriceCents,
      priceLocked: products.priceLocked,
      purchaseRequirements: products.purchaseRequirements,
      availableCount: sql<number>`coalesce(sum(case when ${codeInventory.status} = 'available' then 1 else 0 end), 0)::int`,
    })
    .from(products)
    .leftJoin(codeInventory, eq(codeInventory.productId, products.id))
    .where(and(eq(products.id, id), eq(products.active, true)))
    .groupBy(products.id)
    .limit(1);

  if (!row) return null;
  const { availableCount, externalStock, ...rest } = row;
  return {
    ...rest,
    availableStock:
      rest.supplierProvider === "canboso"
        ? externalStock
        : rest.fulfillmentMode === "instant_code"
          ? availableCount
          : externalStock,
  };
}

export async function listSiblingProductsByBrand(
  product: ProductWithStock
): Promise<ProductWithStock[]> {
  const targetBrandId = classifyProduct(product).brandId;
  const allActive = await listProductsWithStock();
  return allActive
    .filter((p) => classifyProduct(p).brandId === targetBrandId)
    .sort((a, b) => {
      const aInStock = a.availableStock === null || a.availableStock > 0;
      const bInStock = b.availableStock === null || b.availableStock > 0;
      if (aInStock !== bInStock) return aInStock ? -1 : 1;
      return a.priceCents - b.priceCents || a.titleEn.localeCompare(b.titleEn);
    });
}
