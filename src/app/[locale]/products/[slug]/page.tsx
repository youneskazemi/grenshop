import type { Metadata } from "next";
import { ArrowLeft, CheckCircle, Clock } from "@phosphor-icons/react/ssr";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ProductCheckoutForm } from "@/components/ProductCheckoutForm";
import { Link } from "@/i18n/navigation";
import { getServerSession } from "@/lib/auth";
import { getProductBySlugWithStock } from "@/lib/catalog";
import { formatCategoryLabel, formatPriceUsdt } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const product = await getProductBySlugWithStock(slug);
  if (!product) return { title: "Product not found | GrenShop" };

  const isPt = locale === "pt-BR";
  const title = isPt ? product.titlePt : product.titleEn;
  const description = isPt ? product.summaryPt : product.summaryEn;
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  return {
    title: `${title} | GrenShop`,
    description,
    alternates: {
      canonical: `${baseUrl}/${locale}/products/${slug}`,
      languages: {
        en: `${baseUrl}/en/products/${slug}`,
        "pt-BR": `${baseUrl}/pt-BR/products/${slug}`,
      },
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const product = await getProductBySlugWithStock(slug);
  if (!product) {
    notFound();
  }

  const t = await getTranslations({ locale, namespace: "product" });
  const tCatalog = await getTranslations({ locale, namespace: "catalog" });
  const session = await getServerSession();

  const isPt = locale === "pt-BR";
  const title = isPt ? product.titlePt : product.titleEn;
  const summary = isPt ? product.summaryPt : product.summaryEn;
  const description = isPt ? product.descriptionPt : product.descriptionEn;
  const estimate = isPt
    ? product.deliveryEstimatePt
    : product.deliveryEstimateEn;
  const isInstant = product.fulfillmentMode === "instant_code";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: title,
    description,
    category: formatCategoryLabel(product.category, locale),
    offers: {
      "@type": "Offer",
      priceCurrency: "USD",
      price: (product.priceCents / 100).toFixed(2),
      availability:
        product.availableStock !== null && product.availableStock <= 0
          ? "https://schema.org/OutOfStock"
          : "https://schema.org/InStock",
    },
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft size={16} weight="bold" aria-hidden="true" />
          <span>{t("backToCatalog")}</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-semibold text-[var(--ink-muted)]">
                {formatCategoryLabel(product.category, locale)}
              </span>

              {isInstant ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[var(--mint-bg)] text-[var(--mint-ink)]">
                  <CheckCircle size={15} weight="duotone" aria-hidden="true" />
                  <span>{tCatalog("instantCode")}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
                  <Clock size={15} weight="duotone" aria-hidden="true" />
                  <span>{tCatalog("manualQueue")}</span>
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-[var(--ink)]">
              {title}
            </h1>
            <p className="text-base text-[var(--ink-muted)] leading-relaxed">
              {summary}
            </p>
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
            <div>
              <dt className="text-xs text-[var(--ink-muted)]">
                {t("regionLabel")}
              </dt>
              <dd className="font-semibold text-[var(--ink)] mt-0.5">
                {product.region}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--ink-muted)]">
                {t("denominationLabel")}
              </dt>
              <dd className="font-semibold text-[var(--ink)] mt-0.5">
                {product.denomination}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--ink-muted)]">
                {t("deliveryLabel")}
              </dt>
              <dd className="font-semibold text-[var(--ink)] mt-0.5">
                {estimate}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--ink-muted)]">
                {t("stockLabel")}
              </dt>
              <dd className="font-semibold text-[var(--ink)] tabular-nums mt-0.5">
                {product.availableStock !== null
                  ? product.availableStock
                  : t("manualAvailability")}
              </dd>
            </div>
          </dl>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2">
            <div className="text-2xl font-bold text-[var(--ink)] tabular-nums">
              {formatPriceUsdt(product.priceCents)}
            </div>
            <p className="text-sm text-[var(--ink-muted)] leading-relaxed max-w-[68ch]">
              {description}
            </p>
          </div>
        </div>

        <div className="lg:col-span-5">
          <ProductCheckoutForm
            productId={product.id}
            unitPriceCents={product.priceCents}
            fulfillmentMode={product.fulfillmentMode}
            availableStock={product.availableStock}
            defaultEmail={
              session?.user?.email &&
              !session.user.email.endsWith("@telegram.grenshop.local")
                ? session.user.email
                : ""
            }
          />
        </div>
      </div>
    </div>
  );
}
