import type { Metadata } from "next";
import {
  ArrowLeft,
  CheckCircle,
  Clock,
  Warning,
} from "@phosphor-icons/react/ssr";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { BrandMark } from "@/components/BrandMark";
import { CopyInlineButton } from "@/components/CopyInlineButton";
import { ProductArtwork } from "@/components/ProductArtwork";
import { ProductCheckoutForm } from "@/components/ProductCheckoutForm";
import { Link } from "@/i18n/navigation";
import { getServerSession } from "@/lib/auth";
import {
  getProductBySlugWithStock,
  listSiblingProductsByBrand,
} from "@/lib/catalog";
import { listEnabledPaymentMethods } from "@/lib/payments/methods";
import { formatCategoryLabel, formatPriceUsdt } from "@/lib/format";
import {
  classifyProduct,
  cleanProductTitle,
  parseProductDescription,
} from "@/lib/product-catalog-meta";
import { getUserWalletBalance } from "@/lib/wallet/service";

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

  const [t, tCatalog, session, siblings, paymentMethods] = await Promise.all([
    getTranslations({ locale, namespace: "product" }),
    getTranslations({ locale, namespace: "catalog" }),
    getServerSession(),
    listSiblingProductsByBrand(product),
    listEnabledPaymentMethods(),
  ]);

  const isPt = locale === "pt-BR";
  const walletBalanceCents = session?.user
    ? await getUserWalletBalance(session.user.id)
    : null;
  const rawTitle = isPt ? product.titlePt : product.titleEn;
  const rawSummary = isPt ? product.summaryPt : product.summaryEn;
  const title = cleanProductTitle(rawTitle);
  const summary = cleanProductTitle(rawSummary);
  const description = isPt ? product.descriptionPt : product.descriptionEn;
  const estimate = isPt
    ? product.deliveryEstimatePt
    : product.deliveryEstimateEn;
  const isInstant = product.fulfillmentMode === "instant_code";
  const meta = classifyProduct(product);
  const warrantyLabel = isPt ? meta.warrantyLabelPt : meta.warrantyLabelEn;
  const parsedDesc = parseProductDescription(
    description,
    meta.collection === "vpn_security"
  );
  const receiveFormat =
    parsedDesc.deliveryFormat ?? tCatalog(`format_${meta.accessType}`);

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
              <span className="text-xs font-semibold text-[var(--ink)]">
                {meta.brandLabel}
              </span>
              <span aria-hidden="true" className="text-[var(--ink-muted)]">
                ·
              </span>
              <span className="text-xs font-medium text-[var(--ink-muted)]">
                {tCatalog(`collection_${meta.collection}`)}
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

            <div className="flex items-start gap-3.5">
              <BrandMark brandId={meta.brandId} size="lg" />
              <div className="min-w-0 space-y-1.5">
                <h1 className="text-2xl sm:text-3xl font-bold text-[var(--ink)] break-words">
                  {title}
                </h1>
                {summary !== title && (
                  <p className="text-base text-[var(--ink-muted)] leading-relaxed">
                    {summary}
                  </p>
                )}
              </div>
            </div>
          </div>

          <ProductArtwork
            variant="detail"
            imageUrl={product.imageUrl}
            brandId={meta.brandId}
            brandLabel={meta.brandLabel}
            collectionLabel={tCatalog(`collection_${meta.collection}`)}
            title={title}
          />

          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
            {meta.duration && (
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">
                  {t("durationLabel")}
                </dt>
                <dd className="font-semibold text-[var(--ink)] mt-0.5">
                  {meta.duration}
                </dd>
              </div>
            )}
            {meta.quota && (
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">
                  {t("quotaLabel")}
                </dt>
                <dd className="font-semibold text-[var(--ink)] mt-0.5">
                  {meta.quota}
                </dd>
              </div>
            )}
            {meta.devices && (
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">
                  {t("devicesLabel")}
                </dt>
                <dd className="font-semibold text-[var(--ink)] mt-0.5">
                  {meta.devices}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-[var(--ink-muted)]">
                {t("receiveFormatLabel")}
              </dt>
              <dd className="font-semibold text-[var(--ink)] mt-0.5 break-words">
                {receiveFormat}
              </dd>
            </div>
            {warrantyLabel && (
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">
                  {t("warrantyLabel")}
                </dt>
                <dd className="font-semibold text-[var(--ink)] mt-0.5">
                  {warrantyLabel}
                </dd>
              </div>
            )}
            {product.region !== "Global" && (
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">
                  {t("regionLabel")}
                </dt>
                <dd className="font-semibold text-[var(--ink)] mt-0.5">
                  {product.region}
                </dd>
              </div>
            )}
            {product.denomination !== "Standard" && (
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">
                  {t("denominationLabel")}
                </dt>
                <dd className="font-semibold text-[var(--ink)] mt-0.5">
                  {product.denomination}
                </dd>
              </div>
            )}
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

          {siblings.length > 1 && (
            <section
              aria-label={t("otherPlansTitle", { brand: meta.brandLabel })}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3"
            >
              <h2 className="text-sm font-bold text-[var(--ink)]">
                {t("otherPlansTitle", { brand: meta.brandLabel })} (
                {siblings.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-0.5">
                {siblings.map((s) => {
                  const sTitle = cleanProductTitle(isPt ? s.titlePt : s.titleEn);
                  const sMeta = classifyProduct(s);
                  const isCurrent = s.id === product.id;
                  const sOutOfStock =
                    s.availableStock !== null && s.availableStock <= 0;
                  const tierSummary = [sMeta.quota, sMeta.duration, sMeta.devices]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <Link
                      key={s.id}
                      href={`/products/${s.slug}`}
                      aria-current={isCurrent ? "page" : undefined}
                      className={`rounded-lg border p-3 flex items-center justify-between gap-2.5 transition-colors ${
                        isCurrent
                          ? "border-[#7C3AED] bg-[#7C3AED]/8"
                          : "border-[var(--border)] bg-[var(--bg)] hover:border-[#8B5CF6]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--ink)] line-clamp-1">
                          {tierSummary || sTitle}
                        </div>
                        <div className="text-[11px] text-[var(--ink-muted)] line-clamp-1 mt-0.5">
                          {sTitle}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-bold text-[var(--ink)] tabular-nums">
                          {formatPriceUsdt(s.priceCents)}
                        </div>
                        <div
                          className={`text-[11px] font-medium tabular-nums ${
                            isCurrent
                              ? "text-[var(--violet-ink)]"
                              : sOutOfStock
                                ? "text-[var(--danger)]"
                                : "text-[var(--ink-muted)]"
                          }`}
                        >
                          {isCurrent
                            ? t("currentPlanBadge")
                            : s.availableStock !== null
                              ? sOutOfStock
                                ? tCatalog("outOfStock")
                                : tCatalog("inStock", {
                                    count: s.availableStock,
                                  })
                              : tCatalog("manualDispatch")}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {(parsedDesc.apiBaseUrl || parsedDesc.apiModels.length > 0) && (
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
              <h2 className="text-sm font-bold text-[var(--ink)]">
                {t("apiSpecsTitle")}
              </h2>
              {parsedDesc.apiBaseUrl && (
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[var(--ink-muted)]">
                    {t("apiBaseUrlLabel")}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                    <code className="font-mono-code text-xs text-[var(--ink)] break-all">
                      {parsedDesc.apiBaseUrl}
                    </code>
                    <CopyInlineButton
                      value={parsedDesc.apiBaseUrl}
                      copyLabel={t("copyButton")}
                      copiedLabel={t("copiedButton")}
                    />
                  </div>
                </div>
              )}
              {parsedDesc.apiModels.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[var(--ink-muted)]">
                    {t("apiModelsLabel")}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {parsedDesc.apiModels.map((model) => (
                      <span
                        key={model}
                        className="px-2 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border)] font-mono-code text-xs text-[var(--ink)]"
                      >
                        {model}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {(parsedDesc.vpnRequired || parsedDesc.warnings.length > 0) && (
            <section
              aria-label={t("importantNotesTitle")}
              className="rounded-xl border border-[var(--border)] bg-[var(--warning-bg)] text-[var(--warning-ink)] p-4 sm:p-5 space-y-2"
            >
              <div className="flex items-center gap-2 text-sm font-bold">
                <Warning size={17} weight="bold" aria-hidden="true" />
                <h2>{t("importantNotesTitle")}</h2>
              </div>
              <ul className="space-y-1.5 text-xs sm:text-sm leading-relaxed list-disc pl-5">
                {parsedDesc.vpnRequired && <li>{t("vpnRequiredNote")}</li>}
                {parsedDesc.warnings.map((w) => (
                  <li key={w} className="break-words">
                    {w}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
              <div className="text-2xl font-bold text-[var(--ink)] tabular-nums">
                {formatPriceUsdt(product.priceCents)}
              </div>
              <span className="text-xs font-semibold text-[var(--ink-muted)]">
                {t("detailsHeading")}
              </span>
            </div>
            <p className="text-sm text-[var(--ink-muted)] leading-relaxed whitespace-pre-line break-words max-w-[68ch]">
              {parsedDesc.cleanedBody}
            </p>
          </div>
        </div>

        <div className="lg:col-span-5">
          <ProductCheckoutForm
            productId={product.id}
            unitPriceCents={product.priceCents}
            fulfillmentMode={product.fulfillmentMode}
            availableStock={product.availableStock}
            walletBalanceCents={walletBalanceCents}
            paymentMethods={paymentMethods}
            supplierProvider={product.supplierProvider}
            supplierProductId={product.supplierProductId}
            supplierProductType={product.supplierProductType}
            purchaseRequirements={product.purchaseRequirements}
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
