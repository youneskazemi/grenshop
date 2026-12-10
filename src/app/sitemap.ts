import type { MetadataRoute } from "next";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import { routing } from "@/i18n/routing";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const staticPaths = ["", "/guide", "/orders", "/policies"];
  const entries: MetadataRoute.Sitemap = [];

  for (const locale of routing.locales) {
    for (const p of staticPaths) {
      entries.push({
        url: `${baseUrl}/${locale}${p}`,
        changeFrequency: "weekly",
        priority: p === "" ? 1.0 : 0.7,
      });
    }
  }

  try {
    const activeProducts = await db
      .select({ slug: products.slug, createdAt: products.createdAt })
      .from(products)
      .where(eq(products.active, true));

    for (const prod of activeProducts) {
      for (const locale of routing.locales) {
        entries.push({
          url: `${baseUrl}/${locale}/products/${prod.slug}`,
          lastModified: prod.createdAt,
          changeFrequency: "daily",
          priority: 0.9,
        });
      }
    }
  } catch {
    // Allow sitemap build even if DB is offline during container build.
  }

  return entries;
}
