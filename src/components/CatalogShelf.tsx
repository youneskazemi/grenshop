"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CaretLeft,
  CaretRight,
  CheckCircle,
  Clock,
  Cloud,
  FilmStrip,
  Gift,
  GlobeHemisphereWest,
  ImageSquare,
  Key,
  MagnifyingGlass,
  MusicNotes,
  ShieldCheck,
  Sparkle,
  X,
} from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { BrandMark } from "@/components/BrandMark";
import { ProductArtwork } from "@/components/ProductArtwork";
import { Link } from "@/i18n/navigation";
import type { ProductWithStock } from "@/lib/catalog";
import { formatPriceUsdt } from "@/lib/format";
import {
  buildPageNumbers,
  classifyProduct,
  cleanProductTitle,
  COLLECTION_ORDER,
  matchesPriceBucket,
  type AccessType,
  type BrandId,
  type PriceBucketId,
  type ProductMeta,
  type StorefrontCollectionId,
} from "@/lib/product-catalog-meta";

export interface CatalogInitialParams {
  q?: string;
  collection?: string;
  brand?: string;
  price?: string;
  warranty?: string;
  format?: string;
  delivery?: string;
  stock?: boolean;
  sort?: string;
  page?: number;
  perPage?: number;
}

interface CatalogShelfProps {
  products: ProductWithStock[];
  locale: string;
  isSandbox?: boolean;
  initialParams?: CatalogInitialParams;
}

type CollectionFilter = "all" | StorefrontCollectionId;
type BrandFilter = "all" | BrandId;
type WarrantyFilter = "all" | "full" | "limited" | "none";
type FormatFilter = "all" | AccessType;
type DeliveryFilter = "all" | "instant_code" | "manual_queue";
type SortMode =
  | "featured"
  | "popular"
  | "price_asc"
  | "price_desc"
  | "stock_desc"
  | "name_asc";

const VALID_PER_PAGE = [12, 24, 48] as const;

const COLLECTION_ICONS: Record<StorefrontCollectionId, typeof Sparkle> = {
  ai_tools: Sparkle,
  ai_media: FilmStrip,
  design_editing: ImageSquare,
  vpn_security: ShieldCheck,
  streaming: MusicNotes,
  software_office: Key,
  cloud_accounts: Cloud,
  gift_cards: Gift,
};

function sanitizeCollection(val?: string): CollectionFilter {
  if (val && (COLLECTION_ORDER as string[]).includes(val)) {
    return val as StorefrontCollectionId;
  }
  return "all";
}

function sanitizePrice(val?: string): PriceBucketId {
  if (
    val === "under_2" ||
    val === "2_to_5" ||
    val === "5_to_15" ||
    val === "15_plus"
  ) {
    return val;
  }
  return "all";
}

function sanitizeWarranty(val?: string): WarrantyFilter {
  if (val === "full" || val === "limited" || val === "none") {
    return val;
  }
  return "all";
}

function sanitizeFormat(val?: string): FormatFilter {
  if (
    val === "api_credits" ||
    val === "redeem_key" ||
    val === "invite_slot" ||
    val === "account"
  ) {
    return val;
  }
  return "all";
}

function sanitizeDelivery(val?: string): DeliveryFilter {
  if (val === "instant_code" || val === "manual_queue") {
    return val;
  }
  return "all";
}

function sanitizeSort(val?: string): SortMode {
  if (
    val === "popular" ||
    val === "price_asc" ||
    val === "price_desc" ||
    val === "stock_desc" ||
    val === "name_asc"
  ) {
    return val;
  }
  return "featured";
}

function sanitizePerPage(val?: number): number {
  if (val && (VALID_PER_PAGE as readonly number[]).includes(val)) {
    return val;
  }
  return 24;
}

export function CatalogShelf({
  products,
  locale,
  isSandbox = false,
  initialParams,
}: CatalogShelfProps) {
  const t = useTranslations("catalog");
  const isPt = locale === "pt-BR";
  const topRef = useRef<HTMLElement | null>(null);

  const [query, setQuery] = useState(initialParams?.q ?? "");
  const [collection, setCollection] = useState<CollectionFilter>(() =>
    sanitizeCollection(initialParams?.collection)
  );
  const [brand, setBrand] = useState<BrandFilter>(
    () => (initialParams?.brand as BrandFilter) || "all"
  );
  const [priceBucket, setPriceBucket] = useState<PriceBucketId>(() =>
    sanitizePrice(initialParams?.price)
  );
  const [warrantyFilter, setWarrantyFilter] = useState<WarrantyFilter>(() =>
    sanitizeWarranty(initialParams?.warranty)
  );
  const [formatFilter, setFormatFilter] = useState<FormatFilter>(() =>
    sanitizeFormat(initialParams?.format)
  );
  const [delivery, setDelivery] = useState<DeliveryFilter>(() =>
    sanitizeDelivery(initialParams?.delivery)
  );
  const [inStockOnly, setInStockOnly] = useState(
    Boolean(initialParams?.stock)
  );
  const [sortMode, setSortMode] = useState<SortMode>(() =>
    sanitizeSort(initialParams?.sort)
  );
  const [perPage, setPerPage] = useState<number>(() =>
    sanitizePerPage(initialParams?.perPage)
  );
  const [page, setPage] = useState<number>(() =>
    initialParams?.page && initialParams.page > 0 ? initialParams.page : 1
  );
  const [showAllBrands, setShowAllBrands] = useState(false);

  const enrichedProducts = useMemo(() => {
    return products.map((item) => {
      const meta: ProductMeta = classifyProduct(item);
      const rawTitle = isPt ? item.titlePt : item.titleEn;
      const rawSummary = isPt ? item.summaryPt : item.summaryEn;
      const cleanTitle = cleanProductTitle(rawTitle);
      const cleanSummary = cleanProductTitle(rawSummary);
      return {
        item,
        meta,
        cleanTitle,
        cleanSummary,
      };
    });
  }, [products, isPt]);

  const collectionCounts = useMemo(() => {
    const counts = new Map<StorefrontCollectionId, number>();
    for (const entry of enrichedProducts) {
      counts.set(
        entry.meta.collection,
        (counts.get(entry.meta.collection) ?? 0) + 1
      );
    }
    return counts;
  }, [enrichedProducts]);

  const activeCollections = useMemo(
    () =>
      COLLECTION_ORDER.filter((col) => (collectionCounts.get(col) ?? 0) > 0),
    [collectionCounts]
  );

  const hasBothDeliveryModes = useMemo(() => {
    let hasInstant = false;
    let hasManual = false;
    for (const entry of enrichedProducts) {
      if (entry.item.fulfillmentMode === "instant_code") hasInstant = true;
      if (entry.item.fulfillmentMode === "manual_queue") hasManual = true;
      if (hasInstant && hasManual) return true;
    }
    return false;
  }, [enrichedProducts]);

  const brandOptions = useMemo(() => {
    const map = new Map<
      BrandId,
      { brandId: BrandId; brandLabel: string; count: number }
    >();
    for (const entry of enrichedProducts) {
      if (collection !== "all" && entry.meta.collection !== collection) {
        continue;
      }
      const existing = map.get(entry.meta.brandId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(entry.meta.brandId, {
          brandId: entry.meta.brandId,
          brandLabel: entry.meta.brandLabel,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.brandLabel.localeCompare(b.brandLabel)
    );
  }, [enrichedProducts, collection]);

  // If URL had an invalid brand for the current collection, reset cleanly
  useEffect(() => {
    if (
      brand !== "all" &&
      !brandOptions.some((b) => b.brandId === brand)
    ) {
      setBrand("all");
    }
  }, [brand, brandOptions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = enrichedProducts.filter(({ item, meta, cleanTitle, cleanSummary }) => {
      if (collection !== "all" && meta.collection !== collection) return false;
      if (brand !== "all" && meta.brandId !== brand) return false;
      if (!matchesPriceBucket(item.priceCents, priceBucket)) return false;
      if (warrantyFilter !== "all" && meta.warrantyTier !== warrantyFilter) {
        return false;
      }
      if (formatFilter !== "all" && meta.accessType !== formatFilter) {
        return false;
      }
      if (delivery !== "all" && item.fulfillmentMode !== delivery) {
        return false;
      }
      if (
        inStockOnly &&
        item.availableStock !== null &&
        item.availableStock <= 0
      ) {
        return false;
      }
      if (!q) return true;
      return (
        cleanTitle.toLowerCase().includes(q) ||
        cleanSummary.toLowerCase().includes(q) ||
        meta.brandLabel.toLowerCase().includes(q) ||
        item.region.toLowerCase().includes(q) ||
        item.denomination.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortMode === "popular") {
        const aInStock =
          a.item.availableStock === null || a.item.availableStock > 0;
        const bInStock =
          b.item.availableStock === null || b.item.availableStock > 0;
        if (aInStock !== bInStock) {
          return aInStock ? -1 : 1;
        }
        const aSold = a.item.supplierSold ?? -1;
        const bSold = b.item.supplierSold ?? -1;
        if (bSold !== aSold) return bSold - aSold;
        if (a.item.featured !== b.item.featured) {
          return a.item.featured ? -1 : 1;
        }
        return (
          a.item.priceCents - b.item.priceCents ||
          a.cleanTitle.localeCompare(b.cleanTitle)
        );
      }
      if (sortMode === "price_asc") {
        return (
          a.item.priceCents - b.item.priceCents ||
          a.cleanTitle.localeCompare(b.cleanTitle)
        );
      }
      if (sortMode === "price_desc") {
        return (
          b.item.priceCents - a.item.priceCents ||
          a.cleanTitle.localeCompare(b.cleanTitle)
        );
      }
      if (sortMode === "stock_desc") {
        const aStock = a.item.availableStock ?? -1;
        const bStock = b.item.availableStock ?? -1;
        if (bStock !== aStock) return bStock - aStock;
        return a.cleanTitle.localeCompare(b.cleanTitle);
      }
      if (sortMode === "name_asc") {
        return a.cleanTitle.localeCompare(b.cleanTitle);
      }

      // Default ("featured"): featured first, then in-stock before out-of-stock, then price asc
      if (a.item.featured !== b.item.featured) {
        return a.item.featured ? -1 : 1;
      }
      const aInStock =
        a.item.availableStock === null || a.item.availableStock > 0;
      const bInStock =
        b.item.availableStock === null || b.item.availableStock > 0;
      if (aInStock !== bInStock) {
        return aInStock ? -1 : 1;
      }
      return (
        a.item.priceCents - b.item.priceCents ||
        a.cleanTitle.localeCompare(b.cleanTitle)
      );
    });
  }, [
    enrichedProducts,
    query,
    collection,
    brand,
    priceBucket,
    warrantyFilter,
    formatFilter,
    delivery,
    inStockOnly,
    sortMode,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (safePage - 1) * perPage;
  const pageItems = filtered.slice(startIdx, startIdx + perPage);
  const pageNumbers = useMemo(
    () => buildPageNumbers(safePage, totalPages),
    [safePage, totalPages]
  );

  // Sync non-default filter/pagination state cleanly into browser URL
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (collection !== "all") params.set("collection", collection);
    if (brand !== "all") params.set("brand", brand);
    if (priceBucket !== "all") params.set("price", priceBucket);
    if (warrantyFilter !== "all") params.set("warranty", warrantyFilter);
    if (formatFilter !== "all") params.set("format", formatFilter);
    if (delivery !== "all") params.set("delivery", delivery);
    if (inStockOnly) params.set("stock", "1");
    if (sortMode !== "featured") params.set("sort", sortMode);
    if (perPage !== 24) params.set("perPage", String(perPage));
    if (safePage > 1) params.set("page", String(safePage));

    const nextSearch = params.toString();
    const currentSearch = window.location.search.replace(/^\?/, "");
    if (nextSearch !== currentSearch) {
      const nextUrl = nextSearch
        ? `${window.location.pathname}?${nextSearch}`
        : window.location.pathname;
      window.history.replaceState(null, "", nextUrl);
    }
  }, [
    query,
    collection,
    brand,
    priceBucket,
    warrantyFilter,
    formatFilter,
    delivery,
    inStockOnly,
    sortMode,
    perPage,
    safePage,
  ]);

  const hasActiveFilters =
    query.trim() !== "" ||
    collection !== "all" ||
    brand !== "all" ||
    priceBucket !== "all" ||
    warrantyFilter !== "all" ||
    formatFilter !== "all" ||
    delivery !== "all" ||
    inStockOnly;

  const resetAll = () => {
    setQuery("");
    setCollection("all");
    setBrand("all");
    setPriceBucket("all");
    setWarrantyFilter("all");
    setFormatFilter("all");
    setDelivery("all");
    setInStockOnly(false);
    setSortMode("featured");
    setPage(1);
    setShowAllBrands(false);
  };

  const handleCollectionSelect = (nextCol: CollectionFilter) => {
    setCollection(nextCol);
    setBrand("all");
    setShowAllBrands(false);
    setPage(1);
  };

  const goToPage = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    setPage(clamped);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const visibleBrands = showAllBrands
    ? brandOptions
    : brandOptions.slice(0, 12);
  const hiddenBrandCount = Math.max(0, brandOptions.length - 12);
  const activeBrandObj =
    brand !== "all"
      ? brandOptions.find((b) => b.brandId === brand)
      : undefined;

  return (
    <section
      id="catalog-shelf-top"
      ref={topRef}
      aria-label="Product catalog"
      className="space-y-4 sm:space-y-5 scroll-mt-4"
    >
      {/* Collection Tabs */}
      <div
        className="flex items-center gap-2 flex-nowrap overflow-x-auto pb-1"
        role="tablist"
        aria-label={t("allCategories")}
      >
        <button
          type="button"
          role="tab"
          aria-selected={collection === "all"}
          onClick={() => handleCollectionSelect("all")}
          className={`min-h-11 px-3.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            collection === "all"
              ? "bg-[#7C3AED] text-white"
              : "bg-[var(--surface)] border border-[var(--border)] text-[var(--ink)] hover:border-[#8B5CF6]"
          }`}
        >
          <span>{t("allCategories")}</span>
          <span
            className={`text-xs tabular-nums ${
              collection === "all" ? "text-white/85" : "text-[var(--ink-muted)]"
            }`}
          >
            {enrichedProducts.length}
          </span>
        </button>

        {activeCollections.map((colId) => {
          const active = collection === colId;
          const Icon = COLLECTION_ICONS[colId];
          const count = collectionCounts.get(colId) ?? 0;
          return (
            <button
              key={colId}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleCollectionSelect(colId)}
              className={`min-h-11 px-3.5 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? "bg-[#7C3AED] text-white font-semibold"
                  : "bg-[var(--surface)] border border-[var(--border)] text-[var(--ink)] hover:border-[#8B5CF6]"
              }`}
            >
              <Icon size={16} weight="duotone" aria-hidden="true" />
              <span>{t(`collection_${colId}`)}</span>
              <span
                className={`text-xs tabular-nums ${
                  active ? "text-white/85" : "text-[var(--ink-muted)]"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Brand Quick-Filter Strip */}
      {brandOptions.length > 1 && (
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label={t("allBrands")}
        >
          <button
            type="button"
            onClick={() => {
              setBrand("all");
              setPage(1);
            }}
            className={`min-h-9 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              brand === "all"
                ? "bg-[#111827] text-white border-[#111827] dark:bg-[#7C3AED] dark:border-[#7C3AED]"
                : "bg-[var(--surface)] text-[var(--ink)] border-[var(--border)] hover:border-[#8B5CF6]"
            }`}
          >
            {t("allBrands")}
          </button>

          {visibleBrands.map((b) => {
            const active = brand === b.brandId;
            return (
              <button
                key={b.brandId}
                type="button"
                onClick={() => {
                  setBrand(active ? "all" : b.brandId);
                  setPage(1);
                }}
                className={`min-h-9 pl-1.5 pr-2.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? "bg-[#111827] text-white border-[#111827] dark:bg-[#7C3AED] dark:border-[#7C3AED]"
                    : "bg-[var(--surface)] text-[var(--ink)] border-[var(--border)] hover:border-[#8B5CF6]"
                }`}
              >
                <BrandMark brandId={b.brandId} size="xs" />
                <span>{b.brandLabel}</span>
                <span
                  className={`tabular-nums ${
                    active ? "text-white/80" : "text-[var(--ink-muted)]"
                  }`}
                >
                  {b.count}
                </span>
              </button>
            );
          })}

          {hiddenBrandCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllBrands((prev) => !prev)}
              className="min-h-9 px-3 rounded-lg text-xs font-semibold border border-dashed border-[var(--border)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:border-[#8B5CF6] cursor-pointer"
            >
              {showAllBrands
                ? t("fewerBrands")
                : t("moreBrands", { count: hiddenBrandCount })}
            </button>
          )}
        </div>
      )}

      {/* Search, Faceted Filter & Sort Bar */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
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
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={t("searchPlaceholder")}
              className="w-full min-h-11 pl-10 pr-10 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setPage(1);
                }}
                aria-label={t("clearSearch")}
                className="absolute right-2 top-1/2 -translate-y-1/2 size-8 grid place-items-center rounded-md text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
              >
                <X size={14} weight="bold" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="catalog-sort" className="sr-only">
              {t("sortLabel")}
            </label>
            <select
              id="catalog-sort"
              value={sortMode}
              onChange={(e) => {
                setSortMode(e.target.value as SortMode);
                setPage(1);
              }}
              className="w-full md:w-52 min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-medium text-[var(--ink)]"
            >
              <option value="featured">{t("sortFeatured")}</option>
              <option value="popular">{t("sortPopular")}</option>
              <option value="price_asc">{t("sortPriceAsc")}</option>
              <option value="price_desc">{t("sortPriceDesc")}</option>
              <option value="stock_desc">{t("sortStockDesc")}</option>
              <option value="name_asc">{t("sortNameAsc")}</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-[var(--border)]">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label={t("priceAll")}
              value={priceBucket}
              onChange={(e) => {
                setPriceBucket(e.target.value as PriceBucketId);
                setPage(1);
              }}
              className="min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs sm:text-sm font-medium text-[var(--ink)]"
            >
              <option value="all">{t("priceAll")}</option>
              <option value="under_2">{t("priceUnder2")}</option>
              <option value="2_to_5">{t("price2To5")}</option>
              <option value="5_to_15">{t("price5To15")}</option>
              <option value="15_plus">{t("price15Plus")}</option>
            </select>

            <select
              aria-label={t("warrantyAll")}
              value={warrantyFilter}
              onChange={(e) => {
                setWarrantyFilter(e.target.value as WarrantyFilter);
                setPage(1);
              }}
              className="min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs sm:text-sm font-medium text-[var(--ink)]"
            >
              <option value="all">{t("warrantyAll")}</option>
              <option value="full">{t("warrantyFull")}</option>
              <option value="limited">{t("warrantyLimited")}</option>
              <option value="none">{t("warrantyNone")}</option>
            </select>

            <select
              aria-label={t("formatAll")}
              value={formatFilter}
              onChange={(e) => {
                setFormatFilter(e.target.value as FormatFilter);
                setPage(1);
              }}
              className="min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs sm:text-sm font-medium text-[var(--ink)]"
            >
              <option value="all">{t("formatAll")}</option>
              <option value="api_credits">{t("format_api_credits")}</option>
              <option value="redeem_key">{t("format_redeem_key")}</option>
              <option value="account">{t("format_account")}</option>
              <option value="invite_slot">{t("format_invite_slot")}</option>
            </select>

            {hasBothDeliveryModes && (
              <select
                aria-label={t("allDelivery")}
                value={delivery}
                onChange={(e) => {
                  setDelivery(e.target.value as DeliveryFilter);
                  setPage(1);
                }}
                className="min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs sm:text-sm font-medium text-[var(--ink)]"
              >
                <option value="all">{t("allDelivery")}</option>
                <option value="instant_code">{t("instantCode")}</option>
                <option value="manual_queue">{t("manualQueue")}</option>
              </select>
            )}

            <label className="inline-flex min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] cursor-pointer items-center gap-2 text-xs sm:text-sm font-medium text-[var(--ink)]">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(event) => {
                  setInStockOnly(event.target.checked);
                  setPage(1);
                }}
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("inStockOnly")}</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {filtered.length > 0 && (
              <p className="text-xs sm:text-sm font-medium text-[var(--ink-muted)] tabular-nums">
                {t("showingRange", {
                  start: startIdx + 1,
                  end: Math.min(startIdx + pageItems.length, filtered.length),
                  total: filtered.length,
                })}
              </p>
            )}

            <select
              aria-label={t("perPageLabel", { count: perPage })}
              value={perPage}
              onChange={(e) => {
                setPerPage(Number(e.target.value));
                setPage(1);
              }}
              className="min-h-11 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-medium text-[var(--ink)] tabular-nums"
            >
              {VALID_PER_PAGE.map((n) => (
                <option key={n} value={n}>
                  {t("perPageLabel", { count: n })}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Active Filter Chips */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)]">
            <span className="text-xs font-medium text-[var(--ink-muted)]">
              {t("activeFiltersLabel")}:
            </span>
            {collection !== "all" && (
              <button
                type="button"
                onClick={() => handleCollectionSelect("all")}
                className="min-h-8 px-2.5 rounded-md bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink)] inline-flex items-center gap-1.5 hover:bg-[var(--border)] cursor-pointer"
              >
                <span>{t(`collection_${collection}`)}</span>
                <X size={12} weight="bold" aria-hidden="true" />
              </button>
            )}
            {activeBrandObj && (
              <button
                type="button"
                onClick={() => {
                  setBrand("all");
                  setPage(1);
                }}
                className="min-h-8 px-2.5 rounded-md bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink)] inline-flex items-center gap-1.5 hover:bg-[var(--border)] cursor-pointer"
              >
                <span>{activeBrandObj.brandLabel}</span>
                <X size={12} weight="bold" aria-hidden="true" />
              </button>
            )}
            {priceBucket !== "all" && (
              <button
                type="button"
                onClick={() => {
                  setPriceBucket("all");
                  setPage(1);
                }}
                className="min-h-8 px-2.5 rounded-md bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink)] inline-flex items-center gap-1.5 hover:bg-[var(--border)] cursor-pointer"
              >
                <span>
                  {priceBucket === "under_2"
                    ? t("priceUnder2")
                    : priceBucket === "2_to_5"
                      ? t("price2To5")
                      : priceBucket === "5_to_15"
                        ? t("price5To15")
                        : t("price15Plus")}
                </span>
                <X size={12} weight="bold" aria-hidden="true" />
              </button>
            )}
            {warrantyFilter !== "all" && (
              <button
                type="button"
                onClick={() => {
                  setWarrantyFilter("all");
                  setPage(1);
                }}
                className="min-h-8 px-2.5 rounded-md bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink)] inline-flex items-center gap-1.5 hover:bg-[var(--border)] cursor-pointer"
              >
                <span>
                  {warrantyFilter === "full"
                    ? t("warrantyFull")
                    : warrantyFilter === "limited"
                      ? t("warrantyLimited")
                      : t("warrantyNone")}
                </span>
                <X size={12} weight="bold" aria-hidden="true" />
              </button>
            )}
            {formatFilter !== "all" && (
              <button
                type="button"
                onClick={() => {
                  setFormatFilter("all");
                  setPage(1);
                }}
                className="min-h-8 px-2.5 rounded-md bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink)] inline-flex items-center gap-1.5 hover:bg-[var(--border)] cursor-pointer"
              >
                <span>{t(`format_${formatFilter}`)}</span>
                <X size={12} weight="bold" aria-hidden="true" />
              </button>
            )}
            {delivery !== "all" && (
              <button
                type="button"
                onClick={() => {
                  setDelivery("all");
                  setPage(1);
                }}
                className="min-h-8 px-2.5 rounded-md bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink)] inline-flex items-center gap-1.5 hover:bg-[var(--border)] cursor-pointer"
              >
                <span>
                  {delivery === "instant_code"
                    ? t("instantCode")
                    : t("manualQueue")}
                </span>
                <X size={12} weight="bold" aria-hidden="true" />
              </button>
            )}
            {inStockOnly && (
              <button
                type="button"
                onClick={() => {
                  setInStockOnly(false);
                  setPage(1);
                }}
                className="min-h-8 px-2.5 rounded-md bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink)] inline-flex items-center gap-1.5 hover:bg-[var(--border)] cursor-pointer"
              >
                <span>{t("inStockOnly")}</span>
                <X size={12} weight="bold" aria-hidden="true" />
              </button>
            )}
            {query.trim() !== "" && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setPage(1);
                }}
                className="min-h-8 px-2.5 rounded-md bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink)] inline-flex items-center gap-1.5 hover:bg-[var(--border)] cursor-pointer"
              >
                <span>&ldquo;{query.trim()}&rdquo;</span>
                <X size={12} weight="bold" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={resetAll}
              className="min-h-8 px-2.5 rounded-md text-xs font-semibold text-[var(--violet-ink)] hover:underline cursor-pointer"
            >
              {t("resetFilters")}
            </button>
          </div>
        )}
      </div>

      {/* Product Grid or Empty State */}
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
          {pageItems.map(({ item, meta, cleanTitle, cleanSummary }) => {
            const estimate = isPt
              ? item.deliveryEstimatePt
              : item.deliveryEstimateEn;
            const warrantyLabel = isPt
              ? meta.warrantyLabelPt
              : meta.warrantyLabelEn;
            const isInstant = item.fulfillmentMode === "instant_code";
            const outOfStock =
              item.availableStock !== null && item.availableStock <= 0;

            const deliveryBadge = isInstant ? (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-[var(--mint-bg)] text-[var(--mint-ink)]">
                <CheckCircle
                  size={14}
                  weight="duotone"
                  aria-hidden="true"
                />
                <span>{t("instantCode")}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-[var(--surface-subtle)] text-[var(--ink-muted)] border border-[var(--border)]">
                <Clock size={14} weight="duotone" aria-hidden="true" />
                <span>{t("manualQueue")}</span>
              </span>
            );

            return (
              <article
                key={item.id}
                className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] flex flex-col justify-between hover:border-[#8B5CF6] transition-colors"
              >
                <div>
                  <ProductArtwork
                    variant="card"
                    imageUrl={item.imageUrl}
                    brandId={meta.brandId}
                    brandLabel={meta.brandLabel}
                    collectionLabel={t(`collection_${meta.collection}`)}
                    title={cleanTitle}
                    badge={deliveryBadge}
                  />

                  <div className="p-5 pb-4 space-y-3">
                    {/* Clickable Title & Summary */}
                    <div className="space-y-1.5">
                      <h2 className="text-base sm:text-[17px] font-semibold text-[var(--ink)] leading-snug line-clamp-2">
                        <Link
                          href={`/products/${item.slug}`}
                          title={cleanTitle}
                          className="hover:text-[var(--violet-ink)] transition-colors"
                        >
                          {cleanTitle}
                        </Link>
                      </h2>
                      {cleanSummary !== cleanTitle && (
                        <p className="text-xs sm:text-sm text-[var(--ink-muted)] leading-relaxed line-clamp-2">
                          {cleanSummary}
                        </p>
                      )}
                    </div>

                    {/* Compact Spec Pills */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
                      {meta.quota && (
                        <span className="px-2 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border)] font-semibold text-[var(--ink)]">
                          {meta.quota}
                        </span>
                      )}
                      {meta.duration && (
                        <span className="px-2 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border)] font-medium text-[var(--ink)]">
                          {meta.duration}
                        </span>
                      )}
                      {meta.devices && (
                        <span className="px-2 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border)] font-medium text-[var(--ink-muted)]">
                          {meta.devices}
                        </span>
                      )}
                      {warrantyLabel && (
                        <span className="px-2 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border)] font-medium text-[var(--ink-muted)]">
                          {warrantyLabel}
                        </span>
                      )}
                      {item.region !== "Global" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border)] text-[var(--ink-muted)]">
                          <GlobeHemisphereWest
                            size={13}
                            weight="duotone"
                            aria-hidden="true"
                          />
                          <span>{item.region}</span>
                        </span>
                      )}
                      <span className="text-[var(--ink-muted)] px-1">
                        {estimate}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Footer: Price + Stock + CTA */}
                <div className="px-5 py-3.5 border-t border-[var(--border)] flex items-end justify-between gap-3">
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
                    <div
                      className={`text-xs font-medium tabular-nums mt-0.5 ${
                        outOfStock
                          ? "text-[var(--danger)]"
                          : "text-[var(--ink-muted)]"
                      }`}
                    >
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

      {/* Pagination Bar */}
      {totalPages > 1 && (
        <nav
          aria-label="Catalog pagination"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
        >
          <p className="text-xs sm:text-sm font-medium text-[var(--ink-muted)] tabular-nums">
            {t("showingRange", {
              start: startIdx + 1,
              end: Math.min(startIdx + pageItems.length, filtered.length),
              total: filtered.length,
            })}
          </p>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => goToPage(safePage - 1)}
              className="min-h-11 px-3 inline-flex items-center gap-1 rounded-lg border border-[var(--border)] text-xs sm:text-sm font-semibold text-[var(--ink)] hover:border-[#8B5CF6] disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
            >
              <CaretLeft size={14} weight="bold" aria-hidden="true" />
              <span>{t("prevPage")}</span>
            </button>

            {pageNumbers.map((entry, idx) =>
              entry === "ellipsis" ? (
                <span
                  key={`ellipsis-${idx}`}
                  className="px-2 text-sm text-[var(--ink-muted)] select-none"
                >
                  …
                </span>
              ) : (
                <button
                  key={entry}
                  type="button"
                  onClick={() => goToPage(entry)}
                  aria-label={t("pageAria", { page: entry })}
                  aria-current={entry === safePage ? "page" : undefined}
                  className={`min-h-11 min-w-11 px-3 rounded-lg text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                    entry === safePage
                      ? "bg-[#7C3AED] text-white"
                      : "border border-[var(--border)] text-[var(--ink)] hover:border-[#8B5CF6]"
                  }`}
                >
                  {entry}
                </button>
              )
            )}

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => goToPage(safePage + 1)}
              className="min-h-11 px-3 inline-flex items-center gap-1 rounded-lg border border-[var(--border)] text-xs sm:text-sm font-semibold text-[var(--ink)] hover:border-[#8B5CF6] disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
            >
              <span>{t("nextPage")}</span>
              <CaretRight size={14} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}
