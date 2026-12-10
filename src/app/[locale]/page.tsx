import { getTranslations, setRequestLocale } from "next-intl/server";
import { CatalogShelf, type CatalogInitialParams } from "@/components/CatalogShelf";
import { NetworkIcon } from "@/components/NetworkIcon";
import { listProductsWithStock } from "@/lib/catalog";
import { formatPriceUsdt } from "@/lib/format";
import { getActivePaymentProviderName } from "@/lib/payments";
import { classifyProduct } from "@/lib/product-catalog-meta";

export const dynamic = "force-dynamic";

function firstString(
  val: string | string[] | undefined
): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

export default async function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const tHero = await getTranslations({ locale, namespace: "hero" });
  const tSettle = await getTranslations({ locale, namespace: "settlement" });

  const catalogProducts = await listProductsWithStock();
  const isSandbox = getActivePaymentProviderName() === "sandbox";

  const parsedPage = Number(firstString(sp.page));
  const parsedPerPage = Number(firstString(sp.perPage));
  const initialParams: CatalogInitialParams = {
    q: firstString(sp.q),
    collection: firstString(sp.collection),
    brand: firstString(sp.brand),
    price: firstString(sp.price),
    warranty: firstString(sp.warranty),
    format: firstString(sp.format),
    delivery: firstString(sp.delivery),
    stock: firstString(sp.stock) === "1",
    sort: firstString(sp.sort),
    page: Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : undefined,
    perPage:
      Number.isFinite(parsedPerPage) && parsedPerPage > 0
        ? parsedPerPage
        : undefined,
  };

  const totalCount = catalogProducts.length;
  const inStockCount = catalogProducts.filter(
    (p) => p.availableStock === null || p.availableStock > 0
  ).length;
  const brandCount = new Set(
    catalogProducts.map((p) => classifyProduct(p).brandId)
  ).size;
  const minPriceCents =
    totalCount > 0
      ? Math.min(...catalogProducts.map((p) => p.priceCents))
      : null;

  return (
    <div>
      <section
        id="storefront-counter"
        className="bg-[#111827] text-white border-b border-[#1F2937]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-1.5">
              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
                {tHero("title")}
              </h1>
              <p className="text-sm sm:text-base text-gray-300 leading-relaxed">
                {tHero("subtitle")}
              </p>
              {totalCount > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs font-medium text-gray-300 tabular-nums">
                  <span>{tHero("statsProducts", { count: totalCount })}</span>
                  <span aria-hidden="true" className="text-gray-600">
                    ·
                  </span>
                  <span>{tHero("statsInStock", { count: inStockCount })}</span>
                  <span aria-hidden="true" className="text-gray-600">
                    ·
                  </span>
                  <span>{tHero("statsBrands", { count: brandCount })}</span>
                  {minPriceCents !== null && (
                    <>
                      <span aria-hidden="true" className="text-gray-600">
                        ·
                      </span>
                      <span>
                        {tHero("statsFromPrice", {
                          price: formatPriceUsdt(minPriceCents),
                        })}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="hidden sm:flex flex-wrap items-center gap-2 text-xs">
              <span className="text-gray-400 font-medium">
                {tHero("networksLabel")}
              </span>
              {(["BEP20", "TRC20", "ERC20", "POLYGON"] as const).map((network) => (
                <span
                  key={network}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#374151] bg-[#1F2937] font-mono-code font-medium text-gray-200"
                >
                  <NetworkIcon network={network} />
                  USDT {network === "POLYGON" ? "Polygon" : network}
                </span>
              ))}
            </div>
          </div>

          {isSandbox && (
            <div className="rounded-lg border border-[#374151] bg-[#1F2937] px-3.5 py-2 text-xs text-[#5EEAD4]">
              {tHero("sandboxBanner")}
            </div>
          )}
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-12">
        <CatalogShelf
          products={catalogProducts}
          locale={locale}
          isSandbox={isSandbox}
          initialParams={initialParams}
        />

        <section
          aria-labelledby="settlement-heading"
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 space-y-6"
        >
          <h2
            id="settlement-heading"
            className="text-xl sm:text-2xl font-bold text-[var(--ink)]"
          >
            {tSettle("heading")}
          </h2>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-3">
              <h3 className="text-base font-semibold text-[var(--ink)]">
                {tSettle("networkTitle")}
              </h3>
              <p className="text-sm text-[var(--ink-muted)]">
                {tSettle("networkNote")}
              </p>

              <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[var(--surface-subtle)] text-[var(--ink)]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">{tSettle("colNetwork")}</th>
                      <th className="px-4 py-3 font-semibold">{tSettle("colSpeed")}</th>
                      <th className="px-4 py-3 font-semibold">{tSettle("colFees")}</th>
                      <th className="px-4 py-3 font-semibold">{tSettle("colNotes")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    <tr>
                      <td className="px-4 py-3 font-mono-code font-semibold">BEP20</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("bep20Speed")}</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("bep20Fees")}</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">BNB Smart Chain</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-mono-code font-semibold">TRC20</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("trc20Speed")}</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("trc20Fees")}</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("trc20Notes")}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-mono-code font-semibold">ERC20</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("erc20Speed")}</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("erc20Fees")}</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("erc20Notes")}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-mono-code font-semibold">Polygon</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("polygonSpeed")}</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("polygonFees")}</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("polygonNotes")}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <h3 className="text-base font-semibold text-[var(--ink)]">
                {tSettle("rulesTitle")}
              </h3>
              <ul className="space-y-2.5 text-sm text-[var(--ink-muted)] leading-relaxed">
                <li>{tSettle("ruleInstant")}</li>
                <li>{tSettle("ruleManual")}</li>
                <li>{tSettle("ruleUnderpaid")}</li>
                <li>{tSettle("ruleAffiliation")}</li>
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
