import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import { and, eq, like, notInArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  products,
  type FulfillmentMode,
  type ProductCategory,
} from "@/db/schema";
import { isSafeImageUrl } from "@/lib/admin-catalog";

export const CatalogImportItemSchema = z
  .object({
    slug: z.string().trim().min(2).max(160).optional(),
    category: z
      .enum(["gift_cards", "software_licenses", "topup_vouchers"])
      .default("gift_cards"),
    titleEn: z.string().trim().min(2).max(160),
    titlePt: z.string().trim().min(2).max(160).optional(),
    summaryEn: z.string().trim().min(2).max(500).optional(),
    summaryPt: z.string().trim().min(2).max(500).optional(),
    descriptionEn: z.string().trim().min(2).max(4000).optional(),
    descriptionPt: z.string().trim().min(2).max(4000).optional(),
    region: z.string().trim().min(1).max(60).default("Global"),
    denomination: z.string().trim().min(1).max(60).default("Standard"),
    priceUsd: z.number().positive().max(100000).optional(),
    priceCents: z.number().int().positive().max(10000000).optional(),
    fulfillmentMode: z
      .enum(["instant_code", "manual_queue"])
      .default("manual_queue"),
    deliveryEstimateEn: z.string().trim().min(2).max(160).optional(),
    deliveryEstimatePt: z.string().trim().min(2).max(160).optional(),
    featured: z.boolean().default(false),
    stock: z.number().int().min(0).max(1000000).optional(),
    supplierSold: z.number().int().min(0).optional(),
    imageUrl: z
      .string()
      .trim()
      .refine((v) => isSafeImageUrl(v), {
        message: "imageUrl must be an https:// URL or relative / path",
      })
      .optional(),
  })
  .refine(
    (item) => item.priceCents !== undefined || item.priceUsd !== undefined,
    { message: "Each item must provide priceCents or priceUsd" }
  );

const CANBOSO_SLUG_PREFIX = "canboso-";
const CanbosoFeedSchema = z.object({
  success: z.literal(true),
  walletCurrency: z.string(),
  products: z.array(z.object({
    productId: z.string().regex(/^[a-f0-9]{24}$|^slot_chatgpt_business$/i),
    name: z.string(),
    productType: z.enum(["account", "slot", "upgrade_account"]),
    description: z.string().nullish(),
    price: z.object({ amount: z.number(), currency: z.literal("USD") }),
    availability: z.object({
      available: z.number().int(),
      sold: z.number().int().min(0).optional(),
    }),
    purchaseRequirements: z.record(z.unknown()),
  })).min(1).max(500),
});

export interface NormalizedCatalogItem {
  source?: "canboso";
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
  featured: boolean;
  imageUrl?: string;
  supplierSold?: number;
  externalStock: number | null;
}

export const VALID_HEADER_NAME = /^[a-zA-Z0-9-]+$/;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export async function fetchJsonWithLimit(
  url: URL,
  headers: Record<string, string>,
  timeoutMs = 10000
): Promise<unknown> {
  const res = await fetch(url.toString(), {
    method: "GET",
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    throw new Error(`Feed URL returned HTTP ${res.status}`);
  }

  const contentLength = res.headers.get("content-length");
  if (contentLength && Number(contentLength) > MAX_RESPONSE_BYTES) {
    throw new Error("Feed response exceeds 2 MB limit");
  }

  const reader = res.body?.getReader();
  if (!reader) {
    return res.json();
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error("Feed response exceeds 2 MB limit");
      }
      chunks.push(value);
    }
  }

  const text = Buffer.concat(chunks).toString("utf8");
  return JSON.parse(text);
}

function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return base || `item-${crypto.randomBytes(3).toString("hex")}`;
}

export function parseCatalogFeed(input: unknown): NormalizedCatalogItem[] {
  let rawList: unknown;
  let source: NormalizedCatalogItem["source"];
  if (input !== null && typeof input === "object" && "walletCurrency" in input) {
    const feed = CanbosoFeedSchema.parse(input);
    source = "canboso";
    const eligibleProducts = feed.products
      .filter((item) => item.productType === "account" && Object.keys(item.purchaseRequirements).length === 0)
      .map((item) => ({
        slug: `${CANBOSO_SLUG_PREFIX}${item.productId}`,
        category: "software_licenses",
        titleEn: item.name,
        descriptionEn: item.description?.trim().slice(0, 4000) || undefined,
        priceUsd: item.price.amount,
        stock: item.availability.available,
        supplierSold: item.availability.sold,
      }));
    if (eligibleProducts.length === 0) {
      throw new Error("Canboso feed has no products compatible with the current checkout");
    }
    rawList = eligibleProducts;
  } else if (Array.isArray(input)) {
    rawList = input;
  } else if (
    input !== null &&
    typeof input === "object" &&
    Array.isArray((input as { products?: unknown }).products)
  ) {
    rawList = (input as { products: unknown[] }).products;
  } else {
    throw new Error(
      'Feed JSON must be an array of products or an object with a "products" array'
    );
  }

  const parsedArray = z.array(CatalogImportItemSchema).min(1).max(500).parse(rawList);
  const seenSlugs = new Set<string>();

  return parsedArray.map((item) => {
    const baseSlug = slugify(item.slug ?? item.titleEn);
    if (source === "canboso" && seenSlugs.has(baseSlug)) {
      throw new Error(`Duplicate Canboso product ID: ${baseSlug}`);
    }
    let slug = baseSlug;
    let suffix = 2;
    while (seenSlugs.has(slug)) {
      slug = `${baseSlug}-${suffix++}`;
    }
    seenSlugs.add(slug);

    const priceCents =
      item.priceCents !== undefined
        ? item.priceCents
        : Math.round((item.priceUsd ?? 0) * 100);

    const titlePt = item.titlePt ?? item.titleEn;
    const summaryEn = item.summaryEn ?? item.titleEn;
    const summaryPt = item.summaryPt ?? summaryEn;
    const descriptionEn = item.descriptionEn ?? summaryEn;
    const descriptionPt = item.descriptionPt ?? descriptionEn;

    const defaultEstimateEn =
      item.fulfillmentMode === "instant_code"
        ? "Instant after 1 confirmation"
        : "Manual dispatch within 2 hours";
    const defaultEstimatePt =
      item.fulfillmentMode === "instant_code"
        ? "Imediato apos 1 confirmacao"
        : "Envio manual em ate 2 horas";

    return {
      ...(source && { source }),
      slug,
      category: item.category,
      titleEn: item.titleEn,
      titlePt,
      summaryEn,
      summaryPt,
      descriptionEn,
      descriptionPt,
      region: item.region,
      denomination: item.denomination,
      priceCents,
      fulfillmentMode: item.fulfillmentMode,
      deliveryEstimateEn: item.deliveryEstimateEn ?? defaultEstimateEn,
      deliveryEstimatePt: item.deliveryEstimatePt ?? defaultEstimatePt,
      featured: item.featured,
      ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
      ...(item.supplierSold !== undefined
        ? { supplierSold: item.supplierSold }
        : {}),
      externalStock: item.stock ?? null,
    };
  });
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

export function isPrivateIpAddress(rawIp: string): boolean {
  const ip = rawIp.toLowerCase();
  if (net.isIPv4(ip)) {
    return isPrivateIpv4(ip);
  }
  if (!net.isIPv6(ip)) {
    return true;
  }
  if (ip === "::" || ip === "::1") return true;
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
  if (ip.startsWith("fe80:") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) {
    return true;
  }
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) return isPrivateIpv4(mapped);
  }
  return false;
}

export async function validatePublicHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL format");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Feed URL must use https://");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Feed URL must not include embedded credentials");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error("Local or internal hostnames are not permitted");
  }

  if (net.isIP(host)) {
    if (isPrivateIpAddress(host)) {
      throw new Error("Private or loopback IP addresses are not permitted");
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (records.length === 0) {
    throw new Error("Could not resolve feed hostname");
  }
  for (const record of records) {
    if (isPrivateIpAddress(record.address)) {
      throw new Error("Feed hostname resolves to a private or restricted IP");
    }
  }

  return parsed;
}

export async function upsertImportedProducts(
  items: NormalizedCatalogItem[],
  replaceExisting: boolean
): Promise<{ imported: number; deactivated: number }> {
  const syncedAt = new Date();
  return db.transaction(async (tx) => {
    for (const item of items) {
      await tx
        .insert(products)
        .values({
          id: `prod_${crypto.randomUUID().slice(0, 12)}`,
          slug: item.slug,
          category: item.category,
          titleEn: item.titleEn,
          titlePt: item.titlePt,
          summaryEn: item.summaryEn,
          summaryPt: item.summaryPt,
          descriptionEn: item.descriptionEn,
          descriptionPt: item.descriptionPt,
          region: item.region,
          denomination: item.denomination,
          priceCents: item.priceCents,
          fulfillmentMode: item.fulfillmentMode,
          deliveryEstimateEn: item.deliveryEstimateEn,
          deliveryEstimatePt: item.deliveryEstimatePt,
          active: item.source !== "canboso",
          featured: item.featured,
          imageUrl: item.imageUrl ?? null,
          supplierSold: item.supplierSold ?? null,
          externalStock: item.externalStock,
          stockSyncedAt: item.externalStock !== null ? syncedAt : null,
        })
        .onConflictDoUpdate({
          target: products.slug,
          set: {
            category: item.category,
            titleEn: item.titleEn,
            titlePt: item.titlePt,
            summaryEn: item.summaryEn,
            summaryPt: item.summaryPt,
            descriptionEn: item.descriptionEn,
            descriptionPt: item.descriptionPt,
            region: item.region,
            denomination: item.denomination,
            priceCents: item.priceCents,
            fulfillmentMode: item.fulfillmentMode,
            deliveryEstimateEn: item.deliveryEstimateEn,
            deliveryEstimatePt: item.deliveryEstimatePt,
            active: item.source === "canboso"
              ? and(products.active, eq(products.titleEn, item.titleEn), eq(products.descriptionEn, item.descriptionEn))
              : true,
            featured: item.featured,
            ...(item.imageUrl !== undefined ? { imageUrl: item.imageUrl } : {}),
            ...(item.supplierSold !== undefined
              ? { supplierSold: item.supplierSold }
              : {}),
            externalStock: item.externalStock,
            stockSyncedAt: item.externalStock !== null ? syncedAt : null,
          },
        });
    }

    let deactivated = 0;
    if (replaceExisting) {
      const importedSlugs = items.map((i) => i.slug);
      const updated = await tx
        .update(products)
        .set({ active: false })
        .where(and(
          notInArray(products.slug, importedSlugs),
          items[0]?.source === "canboso"
            ? like(products.slug, `${CANBOSO_SLUG_PREFIX}%`)
            : undefined,
        ))
        .returning({ id: products.id });
      deactivated = updated.length;
    }

    return { imported: items.length, deactivated };
  }).catch((error: unknown) => {
    const cause = error instanceof Error ? error.cause : undefined;
    const dbError = cause && typeof cause === "object" && "code" in cause ? cause : error;
    const code = dbError && typeof dbError === "object" && "code" in dbError &&
      typeof dbError.code === "string" && /^[A-Z0-9]{5}$/.test(dbError.code)
      ? dbError.code
      : undefined;
    if (code === "22P05" || code === "22021") {
      throw new Error(`Catalog text could not be stored (PostgreSQL ${code}). Use a UTF-8 GrenShop database and retry.`);
    }
    if (code === "42703" || code === "42P01" || code === "42P10") {
      throw new Error(`Catalog database schema is out of date (PostgreSQL ${code}). Apply the GrenShop database schema, then retry.`);
    }
    throw new Error(`Could not save catalog products${code ? ` (PostgreSQL ${code})` : ""}.`);
  });
}
