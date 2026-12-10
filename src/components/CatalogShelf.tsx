"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle,
  Clock,
  Cloud,
  Code,
  Coins,
  FilmStrip,
  Gift,
  GlobeHemisphereWest,
  ImageSquare,
  Key,
  MagnifyingGlass,
  MusicNotes,
  ShieldCheck,
  Sparkle,
} from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { ProductWithStock } from "@/lib/catalog";
import { formatCategoryLabel, formatPriceUsdt } from "@/lib/format";

interface CatalogShelfProps {
  products: ProductWithStock[];
  locale: string;
  isSandbox?: boolean;
}

const productIconByTitle = [
  [/\b(vpn|kaspersky|norton|adguard)\b/i, ShieldCheck],
  [/\b(api|codex|cursor|autocad)\b/i, Code],
  [/\b(capcut|netflix|youtube|kling|heygen|youku|higgsfield|muse)\b/i, FilmStrip],
  [/\b(spotify|elevenlabs|minimax)\b/i, MusicNotes],
  [/\b(canva|adobe|figma|meitu|wink|xingtu)\b/i, ImageSquare],
  [/\b(icloud|onedrive|google one)\b/i, Cloud],
  [/\b(chatgpt|gemini|grok|copilot|claude)\b/i, Sparkle],
] as const;

export function CatalogShelf({
  products,
  locale,
  isSandbox = false,
}: CatalogShelfProps) {
  const t = useTranslations("catalog");
  const isPt = locale === "pt-BR";

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [delivery, setDelivery] = useState<string>("all");
  const [inStockOnly, setInStockOnly] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (delivery !== "all" && item.fulfillmentMode !== delivery) return false;
      if (inStockOnly && (item.availableStock ?? 0) <= 0) return false;
      if (!q) return true;
      const title = isPt ? item.titlePt : item.titleEn;
      const summary = isPt ? item.summaryPt : item.summaryEn;
      return (
        title.toLowerCase().includes(q) ||
        summary.toLowerCase().includes(q) ||
        item.region.toLowerCase().includes(q) ||
        item.denomination.toLowerCase().includes(q)
      );
    });
  }, [products, category, delivery, inStockOnly, query, isPt]);

  const categoryTabs = [
    { id: "all", label: t("allCategories"), icon: null },
    { id: "gift_cards", label: t("giftCards"), icon: Gift },
    { id: "software_licenses", label: t("softwareLicenses"), icon: Key },
    { id: "topup_vouchers", label: t("topupVouchers"), icon: Coins },
  ];

  const deliveryTabs = [
    { id: "all", label: t("allDelivery") },
    { id: "instant_code", label: t("instantCode") },
    { id: "manual_queue", label: t("manualQueue") },
  ];

  const resetAll = () => {
    setQuery("");
    setCategory("all");
    setDelivery("all");
    setInStockOnly(false);
  };

  return (
    <section aria-label="Product catalog" className="space-y-4 sm:space-y-5">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 justify-between">
          <div className="relative flex-1 max-w-xl">
            <label htmlFor="catalog-search" className="sr-only">
              {t("searchLabel")}
            </label>
            <MagnifyingGlass
              size={16}
              weight="bold"
              className="text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="catalog-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("searchPlaceholder")}
              className="w-full min-h-11 pl-10 pr-4 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div
            className="flex items-center gap-2 flex-nowrap overflow-x-auto sm:flex-wrap pb-0.5 sm:pb-0"
            role="group"
            aria-label={t("allDelivery")}
          >
            {deliveryTabs.map((tab) => {
              const active = delivery === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDelivery(tab.id)}
                  className={`min-h-11 px-3.5 rounded-lg text-sm font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-[#111827] text-white border-[#111827] dark:bg-[#7C3AED] dark:border-[#7C3AED]"
                      : "bg-[var(--bg)] text-[var(--ink)] border-[var(--border)] hover:border-[#8B5CF6]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-[var(--border)]">
          <div
            className="flex items-center gap-2 flex-nowrap overflow-x-auto sm:flex-wrap pb-0.5 sm:pb-0"
            role="group"
            aria-label={t("allCategories")}
          >
            {categoryTabs.map((tab) => {
              const active = category === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`min-h-11 px-3.5 rounded-lg text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-[#7C3AED] text-white"
                      : "bg-[var(--surface-subtle)] text-[var(--ink)] hover:bg-[var(--border)]"
                  }`}
                >
                  {Icon && <Icon size={16} weight="duotone" aria-hidden="true" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 sm:shrink-0">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-[var(--ink)]">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(event) => setInStockOnly(event.target.checked)}
                className="size-4 accent-[#7C3AED]"
              />
              {t("inStockOnly")}
            </label>
            <p className="text-xs sm:text-sm font-medium text-[var(--ink-muted)] tabular-nums">
              {t("showingCount", { count: filtered.length })}
            </p>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center space-y-3">
          <h2 className="text-lg font-semibold text-[var(--ink)]">
            {t("emptyTitle")}
          </h2>
          <p className="text-sm text-[var(--ink-muted)] max-w-md mx-auto">
            {t("emptyDescription")}
          </p>
          <button
            type="button"
            onClick={resetAll}
            className="min-h-11 px-5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            {t("resetFilters")}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item) => {
            const title = isPt ? item.titlePt : item.titleEn;
            const summary = isPt ? item.summaryPt : item.summaryEn;
            const ProductIcon = productIconByTitle.find(([pattern]) => pattern.test(item.titleEn))?.[1]
              ?? (item.category === "gift_cards" ? Gift : item.category === "topup_vouchers" ? Coins : Key);
            const estimate = isPt
              ? item.deliveryEstimatePt
              : item.deliveryEstimateEn;
            const isInstant = item.fulfillmentMode === "instant_code";
            const outOfStock =
              item.availableStock !== null && item.availableStock <= 0;

            return (
              <article
                key={item.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 flex flex-col justify-between gap-5 hover:border-[#8B5CF6] transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-[var(--ink-muted)]">
                      {formatCategoryLabel(item.category, locale)}
                    </span>

                    {isInstant ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[var(--mint-bg)] text-[var(--mint-ink)]">
                        <CheckCircle size={15} weight="duotone" aria-hidden="true" />
                        <span>{t("instantCode")}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
                        <Clock size={15} weight="duotone" aria-hidden="true" />
                        <span>{t("manualQueue")}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink)]">
                      <ProductIcon size={22} weight="duotone" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 space-y-1.5">
                      <h2 className="break-words text-lg font-semibold text-[var(--ink)] leading-snug">
                        {title}
                      </h2>
                      {summary !== title && (
                        <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
                          {summary}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-[var(--ink-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <GlobeHemisphereWest size={15} weight="duotone" aria-hidden="true" />
                      <span>{item.region}</span>
                    </span>
                    <span>{item.denomination}</span>
                    <span>{estimate}</span>
                  </div>
                </div>

                <div className="pt-4 border-t border-[var(--border)] flex items-end justify-between gap-3">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-xl font-bold text-[var(--ink)] tabular-nums whitespace-nowrap">
                        {formatPriceUsdt(item.priceCents)}
                      </span>
                      {isSandbox && (
                        <span className="text-xs font-medium text-[var(--ink-muted)]">
                          ({t("sampleTag")})
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-medium text-[var(--ink-muted)] tabular-nums mt-0.5">
                      {item.availableStock !== null
                        ? outOfStock
                          ? t("outOfStock")
                          : t("inStock", { count: item.availableStock })
                        : t("manualDispatch")}
                    </div>
                  </div>

                  <Link
                    href={`/products/${item.slug}`}
                    className={`min-h-11 px-4 inline-flex items-center justify-center rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                      outOfStock
                        ? "bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:bg-[var(--border)]"
                        : "bg-[#7C3AED] hover:bg-[#6D28D9] text-white"
                    }`}
                  >
                    {t("buyWithUsdt")}
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
