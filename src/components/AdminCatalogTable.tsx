"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MagnifyingGlass, Sparkle, X } from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { BrandMark } from "@/components/BrandMark";
import type {
  CanbosoProductType,
  FulfillmentMode,
  ProductCategory,
  SupplierPurchaseRequirements,
} from "@/db/schema";
import type { PriceActionSchema } from "@/lib/admin-catalog";
import { formatPriceUsdt } from "@/lib/format";
import {
  classifyProduct,
  isSafeImageUrl,
} from "@/lib/product-catalog-meta";
import type { z } from "zod";

export interface AdminCatalogRow {
  id: string;
  slug: string;
  titleEn: string;
  descriptionEn: string;
  category: string;
  priceCents: number;
  fulfillmentMode: string;
  active: boolean;
  featured: boolean;
  imageUrl: string | null;
  externalStock: number | null;
  supplierProvider?: string | null;
  supplierProductType?: CanbosoProductType | null;
  supplierPriceCents?: number | null;
  priceLocked?: boolean;
  purchaseRequirements?: SupplierPurchaseRequirements | null;
}

type StatusFilter = "all" | "active" | "hidden";
type CategoryFilter = "all" | ProductCategory;
type DeliveryFilter = "all" | FulfillmentMode;
type StockFilter = "all" | "in_stock" | "out_of_stock" | "untracked";
type SourceFilter = "all" | "canboso" | "other";
type SortOption =
  | "default"
  | "title_asc"
  | "price_asc"
  | "price_desc"
  | "stock_desc";
type PriceMode = "" | "adjust_percent" | "adjust_cents" | "set_cents";

interface AdminCatalogTableProps {
  catalog: AdminCatalogRow[];
  liveSyncEnabled: boolean;
  busyId: string | null;
  onToggleActive: (item: AdminCatalogRow) => Promise<void>;
  onBulkComplete: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

export function AdminCatalogTable({
  catalog,
  liveSyncEnabled,
  busyId,
  onToggleActive,
  onBulkComplete,
  onError,
}: AdminCatalogTableProps) {
  const t = useTranslations("admin");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [deliveryFilter, setDeliveryFilter] = useState<DeliveryFilter>("all");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("default");

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const lastClickedIndexRef = useRef<number | null>(null);
  const headerCheckboxRef = useRef<HTMLInputElement | null>(null);

  const [bulkCategory, setBulkCategory] = useState<"" | ProductCategory>("");
  const [bulkDelivery, setBulkDelivery] = useState<"" | FulfillmentMode>("");
  const [bulkFeatured, setBulkFeatured] = useState<"" | "true" | "false">("");
  const [bulkPriceMode, setBulkPriceMode] = useState<PriceMode>("");
  const [bulkPriceValue, setBulkPriceValue] = useState("");
  const [bulkImageMode, setBulkImageMode] = useState<"" | "set" | "clear">("");
  const [bulkImageUrl, setBulkImageUrl] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  // Prune any selected IDs that are no longer in the catalog.
  useEffect(() => {
    const validIds = new Set(catalog.map((item) => item.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [catalog]);

  const { activeCount, hiddenCount } = useMemo(() => {
    let active = 0;
    let hidden = 0;
    for (const item of catalog) {
      if (item.active) active++;
      else hidden++;
    }
    return { activeCount: active, hiddenCount: hidden };
  }, [catalog]);

  const hasActiveFilters =
    search.trim() !== "" ||
    statusFilter !== "all" ||
    categoryFilter !== "all" ||
    deliveryFilter !== "all" ||
    stockFilter !== "all" ||
    sourceFilter !== "all" ||
    sortBy !== "default";

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setCategoryFilter("all");
    setDeliveryFilter("all");
    setStockFilter("all");
    setSourceFilter("all");
    setSortBy("default");
    lastClickedIndexRef.current = null;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = catalog.filter((item) => {
      if (statusFilter === "active" && !item.active) return false;
      if (statusFilter === "hidden" && item.active) return false;
      if (categoryFilter !== "all" && item.category !== categoryFilter) {
        return false;
      }
      if (deliveryFilter !== "all" && item.fulfillmentMode !== deliveryFilter) {
        return false;
      }
      if (stockFilter === "in_stock") {
        if (item.externalStock === null || item.externalStock <= 0) return false;
      } else if (stockFilter === "out_of_stock") {
        if (item.externalStock !== 0) return false;
      } else if (stockFilter === "untracked") {
        if (item.externalStock !== null) return false;
      }
      if (sourceFilter === "canboso" && !item.slug.startsWith("canboso-")) {
        return false;
      }
      if (sourceFilter === "other" && item.slug.startsWith("canboso-")) {
        return false;
      }
      if (q) {
        const haystack =
          `${item.titleEn}\n${item.slug}\n${item.descriptionEn}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === "default") return list;

    return [...list].sort((a, b) => {
      if (sortBy === "title_asc") {
        return a.titleEn.localeCompare(b.titleEn);
      }
      if (sortBy === "price_asc") {
        return a.priceCents - b.priceCents;
      }
      if (sortBy === "price_desc") {
        return b.priceCents - a.priceCents;
      }
      // stock_desc: tracked high-to-low, untracked last
      const aStock = a.externalStock ?? -1;
      const bStock = b.externalStock ?? -1;
      if (bStock !== aStock) return bStock - aStock;
      return a.titleEn.localeCompare(b.titleEn);
    });
  }, [
    catalog,
    search,
    statusFilter,
    categoryFilter,
    deliveryFilter,
    stockFilter,
    sourceFilter,
    sortBy,
  ]);

  const selectedInFilteredCount = useMemo(() => {
    let count = 0;
    for (const item of filtered) {
      if (selectedIds.has(item.id)) count++;
    }
    return count;
  }, [filtered, selectedIds]);

  const allFilteredSelected =
    filtered.length > 0 && selectedInFilteredCount === filtered.length;

  useEffect(() => {
    if (!headerCheckboxRef.current) return;
    headerCheckboxRef.current.indeterminate =
      selectedInFilteredCount > 0 && selectedInFilteredCount < filtered.length;
  }, [selectedInFilteredCount, filtered.length]);

  const toggleHeaderSelection = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const item of filtered) {
          next.delete(item.id);
        }
      } else {
        for (const item of filtered) {
          next.add(item.id);
        }
      }
      return next;
    });
  };

  const handleRowSelect = (
    index: number,
    id: string,
    shiftKey: boolean
  ) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const targetChecked = !next.has(id);

      if (
        shiftKey &&
        lastClickedIndexRef.current !== null &&
        lastClickedIndexRef.current >= 0 &&
        lastClickedIndexRef.current < filtered.length
      ) {
        const start = Math.min(lastClickedIndexRef.current, index);
        const end = Math.max(lastClickedIndexRef.current, index);
        for (let i = start; i <= end; i++) {
          const row = filtered[i];
          if (!row) continue;
          if (targetChecked) next.add(row.id);
          else next.delete(row.id);
        }
      } else {
        if (targetChecked) next.add(id);
        else next.delete(id);
      }

      return next;
    });
    lastClickedIndexRef.current = index;
  };

  const selectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const item of filtered) {
        next.add(item.id);
      }
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    lastClickedIndexRef.current = null;
  };

  const resetBulkForm = () => {
    setBulkCategory("");
    setBulkDelivery("");
    setBulkFeatured("");
    setBulkPriceMode("");
    setBulkPriceValue("");
    setBulkImageMode("");
    setBulkImageUrl("");
  };

  const submitBulkPatch = async (payload: {
    active?: boolean;
    featured?: boolean;
    category?: ProductCategory;
    fulfillmentMode?: FulfillmentMode;
    priceAction?: z.infer<typeof PriceActionSchema>;
    priceLocked?: boolean;
    imageUrl?: string | null;
  }) => {
    if (selectedIds.size === 0) return;

    setBulkBusy(true);
    try {
      const res = await fetch("/api/admin/catalog", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productIds: Array.from(selectedIds),
          ...payload,
        }),
      });
      const data = (await res.json()) as {
        updatedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        onError(data.error || t("bulkUpdateFailed"));
        return;
      }

      resetBulkForm();
      clearSelection();
      await onBulkComplete(
        t("bulkUpdateSuccess", { count: data.updatedCount ?? 0 })
      );
    } catch {
      onError(t("bulkUpdateFailed"));
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkApply = async (e: FormEvent) => {
    e.preventDefault();

    const payload: {
      featured?: boolean;
      category?: ProductCategory;
      fulfillmentMode?: FulfillmentMode;
      priceAction?: z.infer<typeof PriceActionSchema>;
      imageUrl?: string | null;
    } = {};

    if (bulkCategory) payload.category = bulkCategory;
    if (bulkDelivery) payload.fulfillmentMode = bulkDelivery;
    if (bulkFeatured === "true") payload.featured = true;
    if (bulkFeatured === "false") payload.featured = false;
    if (bulkImageMode === "clear") {
      payload.imageUrl = null;
    } else if (bulkImageMode === "set") {
      if (!isSafeImageUrl(bulkImageUrl)) {
        onError(t("bulkInvalidImageUrl"));
        return;
      }
      payload.imageUrl = bulkImageUrl.trim();
    }

    if (bulkPriceMode) {
      const numeric = Number(bulkPriceValue);
      if (!Number.isFinite(numeric)) {
        onError(t("bulkInvalidPrice"));
        return;
      }

      if (bulkPriceMode === "adjust_percent") {
        if (numeric === 0 || numeric < -95 || numeric > 1000) {
          onError(t("bulkInvalidPrice"));
          return;
        }
        payload.priceAction = { mode: "adjust_percent", percent: numeric };
      } else if (bulkPriceMode === "adjust_cents") {
        const deltaCents = Math.round(numeric * 100);
        if (
          deltaCents === 0 ||
          deltaCents < -10_000_000 ||
          deltaCents > 10_000_000
        ) {
          onError(t("bulkInvalidPrice"));
          return;
        }
        payload.priceAction = { mode: "adjust_cents", deltaCents };
      } else if (bulkPriceMode === "set_cents") {
        const valueCents = Math.round(numeric * 100);
        if (valueCents <= 0 || valueCents > 10_000_000) {
          onError(t("bulkInvalidPrice"));
          return;
        }
        payload.priceAction = { mode: "set_cents", valueCents };
      }
    }

    if (Object.keys(payload).length === 0) return;
    await submitBulkPatch(payload);
  };

  const hasPendingBulkFormField =
    bulkCategory !== "" ||
    bulkDelivery !== "" ||
    bulkFeatured !== "" ||
    bulkPriceMode !== "" ||
    bulkImageMode !== "";

  const formatCategory = (cat: string) => {
    if (cat === "gift_cards") return t("catGiftCards");
    if (cat === "software_licenses") return t("catSoftwareLicenses");
    if (cat === "topup_vouchers") return t("catTopupVouchers");
    return cat;
  };

  const formatDelivery = (mode: string) => {
    if (mode === "instant_code") return t("deliveryInstant");
    if (mode === "manual_queue") return t("deliveryManual");
    return mode;
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="text-lg font-bold text-[var(--ink)]">
            {t("catalogListTitle")} ({catalog.length})
          </h2>
          <span className="text-xs font-medium text-[var(--ink-muted)] tabular-nums">
            {t("catalogStatusCounts", {
              active: activeCount,
              hidden: hiddenCount,
            })}
          </span>
        </div>

        {(hasActiveFilters || filtered.length !== catalog.length) && (
          <span className="text-xs font-semibold text-[var(--ink-muted)] tabular-nums">
            {t("catalogShowingCount", {
              shown: filtered.length,
              total: catalog.length,
            })}
          </span>
        )}
      </div>

      {/* Filter & Search Toolbar */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <MagnifyingGlass
              size={16}
              weight="bold"
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("catalogSearchPlaceholder")}
              aria-label={t("catalogSearchPlaceholder")}
              className="w-full min-h-11 pl-9 pr-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-11 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] hover:border-[#8B5CF6] text-xs font-semibold text-[var(--ink)] cursor-pointer shrink-0"
            >
              <X size={14} weight="bold" aria-hidden="true" />
              <span>{t("filterReset")}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <select
            aria-label={t("filterAllStatuses")}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-medium text-[var(--ink)]"
          >
            <option value="all">{t("filterAllStatuses")}</option>
            <option value="active">{t("statusActive")}</option>
            <option value="hidden">{t("statusHidden")}</option>
          </select>

          <select
            aria-label={t("filterAllCategories")}
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as CategoryFilter)
            }
            className="min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-medium text-[var(--ink)]"
          >
            <option value="all">{t("filterAllCategories")}</option>
            <option value="gift_cards">{t("catGiftCards")}</option>
            <option value="software_licenses">{t("catSoftwareLicenses")}</option>
            <option value="topup_vouchers">{t("catTopupVouchers")}</option>
          </select>

          <select
            aria-label={t("filterAllDelivery")}
            value={deliveryFilter}
            onChange={(e) =>
              setDeliveryFilter(e.target.value as DeliveryFilter)
            }
            className="min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-medium text-[var(--ink)]"
          >
            <option value="all">{t("filterAllDelivery")}</option>
            <option value="instant_code">{t("deliveryInstant")}</option>
            <option value="manual_queue">{t("deliveryManual")}</option>
          </select>

          <select
            aria-label={t("filterAllStock")}
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as StockFilter)}
            className="min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-medium text-[var(--ink)]"
          >
            <option value="all">{t("filterAllStock")}</option>
            <option value="in_stock">{t("filterStockIn")}</option>
            <option value="out_of_stock">{t("filterStockOut")}</option>
            <option value="untracked">{t("filterStockUntracked")}</option>
          </select>

          <select
            aria-label={t("filterAllSources")}
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
            className="min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-medium text-[var(--ink)]"
          >
            <option value="all">{t("filterAllSources")}</option>
            <option value="canboso">{t("filterSourceCanboso")}</option>
            <option value="other">{t("filterSourceOther")}</option>
          </select>

          <select
            aria-label={t("sortLabel")}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-medium text-[var(--ink)]"
          >
            <option value="default">{t("sortDefault")}</option>
            <option value="title_asc">{t("sortTitleAsc")}</option>
            <option value="price_asc">{t("sortPriceAsc")}</option>
            <option value="price_desc">{t("sortPriceDesc")}</option>
            <option value="stock_desc">{t("sortStockDesc")}</option>
          </select>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <form
          onSubmit={handleBulkApply}
          className="rounded-xl border border-[#8B5CF6]/60 bg-[var(--surface)] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-[#7C3AED] text-white font-semibold tabular-nums">
                {t("bulkSelectedCount", { count: selectedIds.size })}
              </span>
              {selectedInFilteredCount !== selectedIds.size && (
                <span className="text-[var(--ink-muted)] font-medium tabular-nums">
                  ({t("bulkInViewCount", { count: selectedInFilteredCount })})
                </span>
              )}
              {selectedInFilteredCount < filtered.length && (
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={selectAllFiltered}
                  className="min-h-11 px-3 rounded-md border border-[var(--border)] hover:border-[#8B5CF6] font-semibold text-[var(--ink)] cursor-pointer disabled:opacity-50"
                >
                  {t("bulkSelectAllFiltered", { count: filtered.length })}
                </button>
              )}
              <button
                type="button"
                disabled={bulkBusy}
                onClick={clearSelection}
                className="min-h-11 px-3 rounded-md border border-[var(--border)] hover:border-[#8B5CF6] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer disabled:opacity-50"
              >
                {t("bulkClearSelection")}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => submitBulkPatch({ active: true })}
                className="min-h-11 px-3.5 rounded-lg bg-[var(--mint-bg)] text-[var(--mint-ink)] hover:opacity-90 text-xs font-semibold cursor-pointer disabled:opacity-50 tabular-nums"
              >
                {t("bulkActivateSelected", { count: selectedIds.size })}
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => submitBulkPatch({ active: false })}
                className="min-h-11 px-3.5 rounded-lg border border-[var(--border)] hover:border-[var(--danger)] text-xs font-semibold text-[var(--ink)] cursor-pointer disabled:opacity-50 tabular-nums"
              >
                {t("bulkHideSelected", { count: selectedIds.size })}
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => submitBulkPatch({ priceLocked: false })}
                className="min-h-11 px-3.5 rounded-lg border border-[var(--border)] hover:border-[#8B5CF6] text-xs font-semibold text-[var(--ink)] cursor-pointer disabled:opacity-50"
              >
                {t("canbosoUnlockPricesButton")}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-2 border-t border-[var(--border)]">
            <div className="space-y-1">
              <label
                htmlFor="bulk-category"
                className="block text-[11px] font-semibold text-[var(--ink-muted)]"
              >
                {t("bulkCategoryLabel")}
              </label>
              <select
                id="bulk-category"
                value={bulkCategory}
                onChange={(e) =>
                  setBulkCategory(e.target.value as "" | ProductCategory)
                }
                className="w-full min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink)]"
              >
                <option value="">{t("bulkNoChange")}</option>
                <option value="gift_cards">{t("catGiftCards")}</option>
                <option value="software_licenses">
                  {t("catSoftwareLicenses")}
                </option>
                <option value="topup_vouchers">{t("catTopupVouchers")}</option>
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="bulk-delivery"
                className="block text-[11px] font-semibold text-[var(--ink-muted)]"
              >
                {t("bulkDeliveryLabel")}
              </label>
              <select
                id="bulk-delivery"
                value={bulkDelivery}
                onChange={(e) =>
                  setBulkDelivery(e.target.value as "" | FulfillmentMode)
                }
                className="w-full min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink)]"
              >
                <option value="">{t("bulkNoChange")}</option>
                <option value="instant_code">{t("deliveryInstant")}</option>
                <option value="manual_queue">{t("deliveryManual")}</option>
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="bulk-featured"
                className="block text-[11px] font-semibold text-[var(--ink-muted)]"
              >
                {t("bulkFeaturedLabel")}
              </label>
              <select
                id="bulk-featured"
                value={bulkFeatured}
                onChange={(e) =>
                  setBulkFeatured(e.target.value as "" | "true" | "false")
                }
                className="w-full min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink)]"
              >
                <option value="">{t("bulkNoChange")}</option>
                <option value="true">{t("featuredYes")}</option>
                <option value="false">{t("featuredNo")}</option>
              </select>
            </div>

            <div className="space-y-1 sm:col-span-2 lg:col-span-3">
              <label
                htmlFor="bulk-price-mode"
                className="block text-[11px] font-semibold text-[var(--ink-muted)]"
              >
                {t("bulkPriceLabel")}
              </label>
              <div className="flex gap-2">
                <select
                  id="bulk-price-mode"
                  value={bulkPriceMode}
                  onChange={(e) => {
                    setBulkPriceMode(e.target.value as PriceMode);
                    setBulkPriceValue("");
                  }}
                  className="flex-1 min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink)]"
                >
                  <option value="">{t("bulkNoChange")}</option>
                  <option value="adjust_percent">
                    {t("bulkPriceModePercent")}
                  </option>
                  <option value="adjust_cents">
                    {t("bulkPriceModeDelta")}
                  </option>
                  <option value="set_cents">{t("bulkPriceModeExact")}</option>
                </select>
                {bulkPriceMode !== "" && (
                  <input
                    type="number"
                    step="0.01"
                    required
                    aria-label={t("bulkPriceLabel")}
                    value={bulkPriceValue}
                    onChange={(e) => setBulkPriceValue(e.target.value)}
                    placeholder={
                      bulkPriceMode === "adjust_percent"
                        ? t("bulkPricePercentPlaceholder")
                        : bulkPriceMode === "adjust_cents"
                          ? t("bulkPriceDeltaPlaceholder")
                          : t("bulkPriceExactPlaceholder")
                    }
                    className="w-32 min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-xs text-[var(--ink)]"
                  />
                )}
              </div>
            </div>

            <div className="space-y-1 sm:col-span-2 lg:col-span-4">
              <label
                htmlFor="bulk-image-mode"
                className="block text-[11px] font-semibold text-[var(--ink-muted)]"
              >
                {t("bulkImageLabel")}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  id="bulk-image-mode"
                  value={bulkImageMode}
                  onChange={(e) => {
                    setBulkImageMode(e.target.value as "" | "set" | "clear");
                    if (e.target.value !== "set") setBulkImageUrl("");
                  }}
                  className="sm:w-52 min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink)]"
                >
                  <option value="">{t("bulkNoChange")}</option>
                  <option value="set">{t("bulkImageSet")}</option>
                  <option value="clear">{t("bulkImageClear")}</option>
                </select>
                {bulkImageMode === "set" && (
                  <input
                    type="text"
                    required
                    aria-label={t("bulkImageLabel")}
                    value={bulkImageUrl}
                    onChange={(e) => setBulkImageUrl(e.target.value)}
                    placeholder={t("bulkImageUrlPlaceholder")}
                    className="flex-1 min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-xs text-[var(--ink)]"
                  />
                )}
              </div>
            </div>

            <div className="flex items-end lg:col-span-2">
              <button
                type="submit"
                disabled={bulkBusy || !hasPendingBulkFormField}
                className="w-full min-h-11 px-4 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer tabular-nums"
              >
                {bulkBusy
                  ? t("bulkApplying")
                  : t("bulkApplyButton", { count: selectedIds.size })}
              </button>
            </div>
          </div>

          {liveSyncEnabled && hasPendingBulkFormField && (
            <p className="text-xs text-[var(--warning-ink)] bg-[var(--warning-bg)] rounded-lg px-3 py-2">
              {t("bulkSyncWarning")}
            </p>
          )}
        </form>
      )}

      {/* Catalog Table */}
      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full text-left text-sm">
          <thead className="bg-[var(--surface-subtle)] text-[var(--ink)]">
            <tr>
              <th className="w-11 px-3 py-3">
                <input
                  ref={headerCheckboxRef}
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleHeaderSelection}
                  disabled={filtered.length === 0}
                  aria-label={t("selectAllRowsAria")}
                  className="w-4 h-4 accent-[#7C3AED] cursor-pointer align-middle"
                />
              </th>
              <th className="px-4 py-3 font-semibold">Product</th>
              <th className="px-4 py-3 font-semibold">Category</th>
              <th className="px-4 py-3 font-semibold">Price</th>
              <th className="px-4 py-3 font-semibold">Stock</th>
              <th className="px-4 py-3 font-semibold">Delivery</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center">
                  <div className="space-y-3">
                    <p className="text-sm text-[var(--ink-muted)]">
                      {t("catalogEmptyFiltered")}
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="min-h-11 px-4 rounded-lg border border-[var(--border)] hover:border-[#8B5CF6] text-xs font-semibold text-[var(--ink)] cursor-pointer"
                      >
                        {t("filterReset")}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              filtered.map((item, idx) => {
                const isSelected = selectedIds.has(item.id);
                return (
                  <tr
                    key={item.id}
                    className={isSelected ? "bg-[#8B5CF6]/5" : undefined}
                  >
                    <td className="px-3 py-3 align-top">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}}
                        onClick={(e) =>
                          handleRowSelect(idx, item.id, e.shiftKey)
                        }
                        aria-label={t("selectRowAria", {
                          title: item.titleEn,
                        })}
                        className="w-4 h-4 mt-1 accent-[#7C3AED] cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-3 font-semibold text-[var(--ink)]">
                      <div className="flex items-start gap-2.5">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt=""
                            className="size-7 rounded-md object-cover border border-[var(--border)] shrink-0 mt-0.5 bg-[var(--surface-subtle)]"
                          />
                        ) : (
                          <BrandMark
                            brandId={classifyProduct(item).brandId}
                            size="sm"
                            className="mt-0.5"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{item.titleEn}</span>
                            {item.supplierProductType && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[var(--surface-subtle)] border border-[var(--border)] text-[var(--ink-muted)] font-mono-code text-[11px] font-semibold">
                                {item.supplierProductType}
                              </span>
                            )}
                            {item.featured && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#8B5CF6]/15 text-[var(--violet-ink)] text-[11px] font-semibold">
                                <Sparkle
                                  size={11}
                                  weight="fill"
                                  aria-hidden="true"
                                />
                                <span>{t("featuredBadge")}</span>
                              </span>
                            )}
                          </div>
                          <div className="font-mono-code text-xs text-[var(--ink-muted)] font-normal">
                            {item.slug}
                          </div>
                          {item.slug.startsWith("canboso-") &&
                            item.descriptionEn !== item.titleEn && (
                              <details className="text-sm font-normal text-[var(--ink-muted)]">
                                <summary className="min-h-11 cursor-pointer content-center">
                                  {t("reviewDescription")}
                                </summary>
                                <p className="max-h-60 max-w-sm overflow-auto whitespace-pre-wrap break-words">
                                  {item.descriptionEn}
                                </p>
                              </details>
                            )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-muted)]">
                      {formatCategory(item.category)}
                    </td>
                    <td className="px-4 py-3 tabular-nums font-semibold">
                      <div>{formatPriceUsdt(item.priceCents)}</div>
                      {item.supplierPriceCents !== null &&
                        item.supplierPriceCents !== undefined && (
                          <div className="text-[11px] font-normal text-[var(--ink-muted)] mt-0.5">
                            {t("canbosoSupplierCost")}:{" "}
                            {formatPriceUsdt(item.supplierPriceCents)} ·{" "}
                            {t("canbosoProfit")}:{" "}
                            <span
                              className={
                                item.priceCents - item.supplierPriceCents > 0
                                  ? "text-[var(--mint-ink)] font-medium"
                                  : "text-[var(--danger)] font-medium"
                              }
                            >
                              {formatPriceUsdt(
                                item.priceCents - item.supplierPriceCents
                              )}
                            </span>
                          </div>
                        )}
                      {item.priceLocked && (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-[#8B5CF6]/15 text-[var(--violet-ink)] text-[10px] font-semibold">
                          {t("canbosoPriceLockedBadge")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[var(--ink-muted)]">
                      {item.externalStock !== null ? item.externalStock : "-"}
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-muted)]">
                      {formatDelivery(item.fulfillmentMode)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2.5 py-1 rounded-md text-xs font-semibold ${
                          item.active
                            ? "bg-[var(--mint-bg)] text-[var(--mint-ink)]"
                            : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                        }`}
                      >
                        {item.active ? t("statusActive") : t("statusHidden")}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={busyId === item.id || bulkBusy}
                        onClick={() => onToggleActive(item)}
                        className="min-h-11 px-3.5 rounded-lg border border-[var(--border)] hover:border-[#8B5CF6] disabled:opacity-50 text-xs font-semibold text-[var(--ink)] cursor-pointer"
                      >
                        {item.active ? t("hideAction") : t("activateAction")}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
