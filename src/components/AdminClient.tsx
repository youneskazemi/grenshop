"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowsClockwise,
  CloudArrowDown,
  LinkBreak,
  Package,
} from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import type { PublicCatalogFeedConfig } from "@/lib/catalog-sync";
import { formatPriceUsdt } from "@/lib/format";

export interface AdminOrderRow {
  id: string;
  orderNumber: string;
  customerEmail: string;
  productTitleEn: string;
  quantity: number;
  totalPriceCents: number;
  network: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  deliveredPayload: string | null;
}

export interface AdminInventoryRow {
  productId: string;
  slug: string;
  titleEn: string;
  fulfillmentMode: string;
  priceCents: number;
  availableCount: number;
  deliveredCount: number;
}

export interface AdminCatalogRow {
  id: string;
  slug: string;
  titleEn: string;
  descriptionEn: string;
  category: string;
  priceCents: number;
  fulfillmentMode: string;
  active: boolean;
  externalStock: number | null;
}

const EXAMPLE_CATALOG_JSON = JSON.stringify(
  {
    products: [
      {
        slug: "example-cloud-voucher-25",
        category: "topup_vouchers",
        titleEn: "Cloud Hosting $25 Prepaid Voucher",
        titlePt: "Voucher Pre-Pago Cloud Hosting $25",
        summaryEn: "Prepaid infrastructure credit code redeemable on your cloud billing portal.",
        summaryPt: "Codigo de credito pre-pago resgatavel no seu painel de cobranca cloud.",
        region: "Global",
        denomination: "$25 USD",
        priceUsd: 26.0,
        fulfillmentMode: "instant_code",
        featured: true,
        stock: 25,
      },
    ],
  },
  null,
  2
);

export function AdminClient({
  initialOrders,
  initialInventory,
  initialCatalog,
  initialFeedConfig,
}: {
  initialOrders: AdminOrderRow[];
  initialInventory: AdminInventoryRow[];
  initialCatalog: AdminCatalogRow[];
  initialFeedConfig: PublicCatalogFeedConfig | null;
}) {
  const t = useTranslations("admin");
  const tCheckout = useTranslations("checkout");

  const [tab, setTab] = useState<"queue" | "inventory" | "catalog">("queue");
  const [orders, setOrders] = useState<AdminOrderRow[]>(initialOrders);
  const [inventory, setInventory] =
    useState<AdminInventoryRow[]>(initialInventory);
  const [catalog, setCatalog] = useState<AdminCatalogRow[]>(initialCatalog);
  const [payloadInputs, setPayloadInputs] = useState<Record<string, string>>(
    {}
  );
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [feedUrl, setFeedUrl] = useState("");
  const [authHeaderName, setAuthHeaderName] = useState("");
  const [authHeaderValue, setAuthHeaderValue] = useState("");
  const [rawJson, setRawJson] = useState("");
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [importing, setImporting] = useState(false);

  const [feedConfig, setFeedConfig] = useState<PublicCatalogFeedConfig | null>(
    initialFeedConfig
  );
  const [syncUrl, setSyncUrl] = useState(initialFeedConfig?.feedUrl ?? "");
  const [syncHeaderName, setSyncHeaderName] = useState(
    initialFeedConfig?.authHeaderName ?? ""
  );
  const [syncHeaderValue, setSyncHeaderValue] = useState("");
  const [clearSyncHeader, setClearSyncHeader] = useState(false);
  const [syncIntervalSeconds, setSyncIntervalSeconds] = useState(
    initialFeedConfig?.syncIntervalSeconds ?? 120
  );
  const [syncEnabled, setSyncEnabled] = useState(
    initialFeedConfig?.enabled ?? true
  );
  const [syncLiveCheckout, setSyncLiveCheckout] = useState(
    initialFeedConfig?.liveCheckoutCheck ?? true
  );
  const [syncFailClosed, setSyncFailClosed] = useState(
    initialFeedConfig?.failClosedOnCheckout ?? false
  );
  const [syncReplaceExisting, setSyncReplaceExisting] = useState(
    initialFeedConfig?.replaceExisting ?? false
  );
  const [syncBusy, setSyncBusy] = useState(false);

  const pendingQueue = orders.filter(
    (o) => o.fulfillmentStatus === "manual_pending"
  );

  const applyConfigState = (cfg: PublicCatalogFeedConfig | null) => {
    setFeedConfig(cfg);
    if (cfg) {
      setSyncUrl(cfg.feedUrl);
      setSyncHeaderName(cfg.authHeaderName ?? "");
      setSyncHeaderValue("");
      setClearSyncHeader(false);
      setSyncIntervalSeconds(cfg.syncIntervalSeconds);
      setSyncEnabled(cfg.enabled);
      setSyncLiveCheckout(cfg.liveCheckoutCheck);
      setSyncFailClosed(cfg.failClosedOnCheckout);
      setSyncReplaceExisting(cfg.replaceExisting);
    }
  };

  const reloadAdminData = async () => {
    const [oRes, iRes, cRes, sRes] = await Promise.all([
      fetch("/api/admin/orders", { cache: "no-store" }),
      fetch("/api/admin/inventory", { cache: "no-store" }),
      fetch("/api/admin/catalog", { cache: "no-store" }),
      fetch("/api/admin/catalog/sync", { cache: "no-store" }),
    ]);
    if (oRes.ok) {
      const oData = (await oRes.json()) as { orders: AdminOrderRow[] };
      setOrders(oData.orders);
    }
    if (iRes.ok) {
      const iData = (await iRes.json()) as { inventory: AdminInventoryRow[] };
      setInventory(iData.inventory);
    }
    if (cRes.ok) {
      const cData = (await cRes.json()) as { products: AdminCatalogRow[] };
      setCatalog(cData.products);
    }
    if (sRes.ok) {
      const sData = (await sRes.json()) as {
        config: PublicCatalogFeedConfig | null;
      };
      applyConfigState(sData.config);
    }
  };

  const handleFulfill = async (orderId: string, e: FormEvent) => {
    e.preventDefault();
    const payload = payloadInputs[orderId]?.trim();
    if (!payload) return;

    setBusyId(orderId);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/fulfill`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        setErrorMsg(err.error || "Fulfillment failed");
      } else {
        setPayloadInputs((prev) => ({ ...prev, [orderId]: "" }));
        await reloadAdminData();
        setFeedback("Order marked as fulfilled.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleAddCodes = async (productId: string, e: FormEvent) => {
    e.preventDefault();
    const codesText = codeInputs[productId]?.trim();
    if (!codesText) return;

    setBusyId(productId);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, codesText }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        setErrorMsg(err.error || "Failed to add codes");
      } else {
        const data = (await res.json()) as { added: number };
        setCodeInputs((prev) => ({ ...prev, [productId]: "" }));
        await reloadAdminData();
        setFeedback(`Added ${data.added} code(s) to inventory.`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleImportCatalog = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);

    if (!feedUrl.trim() && !rawJson.trim()) {
      setErrorMsg(t("importMissingSource"));
      return;
    }

    setImporting(true);
    try {
      const res = await fetch("/api/admin/catalog/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feedUrl: feedUrl.trim() || undefined,
          authHeaderName: authHeaderName.trim() || undefined,
          authHeaderValue: authHeaderValue.trim() || undefined,
          rawJson: rawJson.trim() || undefined,
          replaceExisting,
        }),
      });
      const data = (await res.json()) as {
        imported?: number;
        deactivated?: number;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || t("importFailed"));
      } else {
        await reloadAdminData();
        setFeedback(
          t("importSuccess", {
            imported: data.imported ?? 0,
            deactivated: data.deactivated ?? 0,
          })
        );
      }
    } catch {
      setErrorMsg(t("importFailed"));
    } finally {
      setImporting(false);
    }
  };

  const handleToggleActive = async (item: AdminCatalogRow) => {
    setBusyId(item.id);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/catalog", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: item.id,
          active: !item.active,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        setErrorMsg(err.error || "Failed to update product status");
      } else {
        await reloadAdminData();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveAndSync = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    setSyncBusy(true);
    try {
      const res = await fetch("/api/admin/catalog/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feedUrl: syncUrl.trim(),
          authHeaderName: syncHeaderName.trim() || undefined,
          authHeaderValue: syncHeaderValue.trim() || undefined,
          clearAuthHeader: clearSyncHeader,
          replaceExisting: syncReplaceExisting,
          syncIntervalSeconds,
          liveCheckoutCheck: syncLiveCheckout,
          failClosedOnCheckout: syncFailClosed,
          enabled: syncEnabled,
          syncNow: true,
        }),
      });
      const data = (await res.json()) as {
        config?: PublicCatalogFeedConfig | null;
        syncResult?: {
          synced?: boolean;
          imported?: number;
          deactivated?: number;
          skipped?: boolean;
        };
        error?: string;
      };
      if (data.config !== undefined) {
        applyConfigState(data.config);
      }
      if (!res.ok) {
        setErrorMsg(data.error || t("syncFailed"));
      } else {
        await reloadAdminData();
        if (data.syncResult?.synced) {
          setFeedback(
            t("syncSavedSuccess", {
              imported: data.syncResult.imported ?? 0,
              deactivated: data.syncResult.deactivated ?? 0,
            })
          );
        } else {
          setFeedback(t("syncSettingsSaved"));
        }
      }
    } catch {
      setErrorMsg(t("syncFailed"));
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setFeedback(null);
    setErrorMsg(null);
    setSyncBusy(true);
    try {
      const res = await fetch("/api/admin/catalog/sync", {
        method: "POST",
      });
      const data = (await res.json()) as {
        config?: PublicCatalogFeedConfig | null;
        syncResult?: { imported?: number; deactivated?: number };
        error?: string;
      };
      if (data.config !== undefined) {
        applyConfigState(data.config);
      }
      if (!res.ok) {
        setErrorMsg(data.error || t("syncFailed"));
      } else {
        await reloadAdminData();
        setFeedback(
          t("syncSavedSuccess", {
            imported: data.syncResult?.imported ?? 0,
            deactivated: data.syncResult?.deactivated ?? 0,
          })
        );
      }
    } catch {
      setErrorMsg(t("syncFailed"));
    } finally {
      setSyncBusy(false);
    }
  };

  const handleDisconnectSync = async () => {
    setFeedback(null);
    setErrorMsg(null);
    setSyncBusy(true);
    try {
      const res = await fetch("/api/admin/catalog/sync", {
        method: "DELETE",
      });
      if (!res.ok) {
        setErrorMsg(t("syncFailed"));
      } else {
        setFeedConfig(null);
        setSyncUrl("");
        setSyncHeaderName("");
        setSyncHeaderValue("");
        setClearSyncHeader(false);
        setFeedback(t("syncDisconnected"));
      }
    } catch {
      setErrorMsg(t("syncFailed"));
    } finally {
      setSyncBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          className="inline-flex flex-wrap rounded-lg bg-[var(--surface-subtle)] p-1 border border-[var(--border)] gap-1"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "queue"}
            onClick={() => setTab("queue")}
            className={`min-h-11 px-4 rounded-md text-sm font-semibold cursor-pointer ${
              tab === "queue"
                ? "bg-[var(--surface)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
            }`}
          >
            {t("tabQueue")} ({pendingQueue.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "inventory"}
            onClick={() => setTab("inventory")}
            className={`min-h-11 px-4 rounded-md text-sm font-semibold cursor-pointer ${
              tab === "inventory"
                ? "bg-[var(--surface)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
            }`}
          >
            {t("tabInventory")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "catalog"}
            onClick={() => setTab("catalog")}
            className={`min-h-11 px-4 rounded-md text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === "catalog"
                ? "bg-[var(--surface)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
            }`}
          >
            <Package size={16} weight="duotone" aria-hidden="true" />
            <span>{t("tabCatalog")}</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          {feedback && (
            <div className="text-sm font-semibold text-[var(--mint-ink)]">
              {feedback}
            </div>
          )}
          {errorMsg && (
            <div role="alert" className="text-sm font-semibold text-[var(--danger)]">
              {errorMsg}
            </div>
          )}
        </div>
      </div>

      {tab === "queue" && (
        <div className="space-y-8">
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--ink)]">
              {t("pendingQueueTitle")}
            </h2>
            {pendingQueue.length === 0 ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-muted)]">
                {t("emptyQueue")}
              </div>
            ) : (
              <div className="space-y-4">
                {pendingQueue.map((ord) => (
                  <form
                    key={ord.id}
                    onSubmit={(e) => handleFulfill(ord.id, e)}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div>
                        <span className="font-mono-code font-bold text-[var(--ink)]">
                          {ord.orderNumber}
                        </span>
                        {" · "}
                        <span className="font-semibold text-[var(--ink)]">
                          {ord.productTitleEn}
                        </span>
                        {" (x"}
                        {ord.quantity}
                        {") · "}
                        <span className="text-[var(--ink-muted)]">
                          {ord.customerEmail}
                        </span>
                      </div>
                      <span className="font-bold tabular-nums text-[var(--ink)]">
                        {formatPriceUsdt(ord.totalPriceCents)}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={payloadInputs[ord.id] ?? ""}
                        onChange={(e) =>
                          setPayloadInputs((prev) => ({
                            ...prev,
                            [ord.id]: e.target.value,
                          }))
                        }
                        placeholder={t("payloadPlaceholder")}
                        className="flex-1 min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
                      />
                      <button
                        type="submit"
                        disabled={busyId === ord.id}
                        className="min-h-11 px-5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                      >
                        {busyId === ord.id ? t("fulfilling") : t("fulfillButton")}
                      </button>
                    </div>
                  </form>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--ink)]">
              {t("allOrdersTitle")}
            </h2>
            <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--surface-subtle)] text-[var(--ink)]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Order</th>
                    <th className="px-4 py-3 font-semibold">Product</th>
                    <th className="px-4 py-3 font-semibold">Email</th>
                    <th className="px-4 py-3 font-semibold">Total</th>
                    <th className="px-4 py-3 font-semibold">Payment</th>
                    <th className="px-4 py-3 font-semibold">Fulfillment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {orders.map((ord) => (
                    <tr key={ord.id}>
                      <td className="px-4 py-3 font-mono-code font-semibold">
                        {ord.orderNumber}
                      </td>
                      <td className="px-4 py-3">{ord.productTitleEn}</td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">
                        {ord.customerEmail}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-semibold">
                        {formatPriceUsdt(ord.totalPriceCents)}
                      </td>
                      <td className="px-4 py-3">
                        {tCheckout(`states.${ord.paymentStatus}`)}
                      </td>
                      <td className="px-4 py-3">
                        {tCheckout(`states.${ord.fulfillmentStatus}`)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === "inventory" && (
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">
            {t("inventoryTitle")}
          </h2>
          <div className="space-y-4">
            {inventory.map((item) => (
              <div
                key={item.productId}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-[var(--ink)]">
                      {item.titleEn}
                    </h3>
                    <p className="text-xs text-[var(--ink-muted)]">
                      {item.fulfillmentMode} · {formatPriceUsdt(item.priceCents)}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-sm tabular-nums">
                    <span>
                      <strong>{item.availableCount}</strong> {t("availableCol")}
                    </span>
                    <span className="text-[var(--ink-muted)]">
                      <strong>{item.deliveredCount}</strong> {t("deliveredCol")}
                    </span>
                  </div>
                </div>

                {item.fulfillmentMode === "instant_code" && (
                  <form
                    onSubmit={(e) => handleAddCodes(item.productId, e)}
                    className="flex flex-col sm:flex-row gap-2.5"
                  >
                    <textarea
                      rows={2}
                      value={codeInputs[item.productId] ?? ""}
                      onChange={(e) =>
                        setCodeInputs((prev) => ({
                          ...prev,
                          [item.productId]: e.target.value,
                        }))
                      }
                      placeholder={t("addCodesPlaceholder")}
                      className="flex-1 px-3.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-xs text-[var(--ink)]"
                    />
                    <button
                      type="submit"
                      disabled={busyId === item.productId}
                      className="min-h-11 px-4 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-semibold shrink-0 cursor-pointer"
                    >
                      {busyId === item.productId
                        ? t("addingCodes")
                        : t("addCodesButton")}
                    </button>
                  </form>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === "catalog" && (
        <div className="space-y-8">
          <form
            onSubmit={handleSaveAndSync}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4"
            noValidate
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--ink)]">
                  {t("liveSyncTitle")}
                </h2>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  {t("liveSyncSubtitle")}
                </p>
              </div>
              {feedConfig && (
                <div
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    feedConfig.lastSyncStatus === "error"
                      ? "bg-[var(--danger-bg)] text-[var(--danger)]"
                      : feedConfig.lastSyncStatus === "ok"
                        ? "bg-[var(--mint-bg)] text-[var(--mint-ink)]"
                        : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                  }`}
                >
                  {feedConfig.lastSyncStatus === "ok"
                    ? `${t("lastSyncStatusOk")} · ${t("lastSyncImported", {
                        count: feedConfig.lastImportedCount ?? 0,
                      })}`
                    : feedConfig.lastSyncStatus === "error"
                      ? t("lastSyncStatusError")
                      : t("neverSynced")}
                  {feedConfig.lastSyncedAt && (
                    <span className="font-normal ml-2">
                      ({new Date(feedConfig.lastSyncedAt).toLocaleString()})
                    </span>
                  )}
                </div>
              )}
            </div>

            {feedConfig?.lastSyncError && (
              <div
                role="alert"
                className="rounded-lg bg-[var(--danger-bg)] text-[var(--danger)] px-3.5 py-2.5 text-xs font-medium"
              >
                {feedConfig.lastSyncError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="live-sync-url"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {t("feedUrlLabel")}
                </label>
                <input
                  id="live-sync-url"
                  type="url"
                  required
                  value={syncUrl}
                  onChange={(e) => setSyncUrl(e.target.value)}
                  placeholder="https://api.your-distributor.com/v1/catalog.json"
                  className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="live-sync-interval"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {t("syncIntervalLabel")}
                </label>
                <select
                  id="live-sync-interval"
                  value={syncIntervalSeconds}
                  onChange={(e) =>
                    setSyncIntervalSeconds(Number(e.target.value))
                  }
                  className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                >
                  {[60, 120, 300, 600].map((sec) => (
                    <option key={sec} value={sec}>
                      {t("syncIntervalOption", { seconds: sec })}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="live-sync-header-name"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {t("authHeaderNameLabel")}
                </label>
                <input
                  id="live-sync-header-name"
                  type="text"
                  value={syncHeaderName}
                  onChange={(e) => setSyncHeaderName(e.target.value)}
                  placeholder="Authorization or x-api-key"
                  className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="live-sync-header-value"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {t("authHeaderValueLabel")}
                </label>
                <input
                  id="live-sync-header-value"
                  type="password"
                  value={syncHeaderValue}
                  onChange={(e) => setSyncHeaderValue(e.target.value)}
                  placeholder={
                    feedConfig?.hasAuthHeaderValue
                      ? t("authHeaderSavedPlaceholder")
                      : "Bearer your-token"
                  }
                  className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <label className="inline-flex items-center gap-2.5 text-sm text-[var(--ink)] cursor-pointer min-h-11">
                <input
                  type="checkbox"
                  checked={syncEnabled}
                  onChange={(e) => setSyncEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#7C3AED]"
                />
                <span>{t("syncEnabledLabel")}</span>
              </label>

              <label className="inline-flex items-center gap-2.5 text-sm text-[var(--ink)] cursor-pointer min-h-11">
                <input
                  type="checkbox"
                  checked={syncLiveCheckout}
                  onChange={(e) => setSyncLiveCheckout(e.target.checked)}
                  className="w-4 h-4 accent-[#7C3AED]"
                />
                <span>{t("liveCheckoutCheckLabel")}</span>
              </label>

              <label className="inline-flex items-center gap-2.5 text-sm text-[var(--ink)] cursor-pointer min-h-11">
                <input
                  type="checkbox"
                  checked={syncFailClosed}
                  onChange={(e) => setSyncFailClosed(e.target.checked)}
                  className="w-4 h-4 accent-[#7C3AED]"
                />
                <span>{t("failClosedLabel")}</span>
              </label>

              <label className="inline-flex items-center gap-2.5 text-sm text-[var(--ink)] cursor-pointer min-h-11">
                <input
                  type="checkbox"
                  checked={syncReplaceExisting}
                  onChange={(e) => setSyncReplaceExisting(e.target.checked)}
                  className="w-4 h-4 accent-[#7C3AED]"
                />
                <span>{t("replaceExistingLabel")}</span>
              </label>

              {feedConfig?.hasAuthHeaderValue && (
                <label className="inline-flex items-center gap-2.5 text-sm text-[var(--ink)] cursor-pointer min-h-11">
                  <input
                    type="checkbox"
                    checked={clearSyncHeader}
                    onChange={(e) => setClearSyncHeader(e.target.checked)}
                    className="w-4 h-4 accent-[#7C3AED]"
                  />
                  <span>{t("clearAuthHeaderLabel")}</span>
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[var(--border)]">
              {feedConfig && (
                <>
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={handleDisconnectSync}
                    className="min-h-11 px-4 inline-flex items-center gap-2 rounded-lg border border-[var(--border)] hover:border-[var(--danger)] text-sm font-semibold text-[var(--ink)] disabled:opacity-50 cursor-pointer"
                  >
                    <LinkBreak size={16} weight="bold" aria-hidden="true" />
                    <span>{t("disconnectButton")}</span>
                  </button>
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={handleSyncNow}
                    className="min-h-11 px-4 inline-flex items-center gap-2 rounded-lg border border-[var(--border)] hover:border-[#8B5CF6] text-sm font-semibold text-[var(--ink)] disabled:opacity-50 cursor-pointer"
                  >
                    <ArrowsClockwise size={16} weight="bold" aria-hidden="true" />
                    <span>{t("syncNowButton")}</span>
                  </button>
                </>
              )}
              <button
                type="submit"
                disabled={syncBusy || !syncUrl.trim()}
                className="min-h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer shrink-0"
              >
                <ArrowsClockwise size={16} weight="bold" aria-hidden="true" />
                <span>
                  {syncBusy ? t("savingAndSyncing") : t("saveAndSyncButton")}
                </span>
              </button>
            </div>
          </form>

          <form
            onSubmit={handleImportCatalog}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4"
            noValidate
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--ink)]">
                  {t("importTitle")}
                </h2>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  {t("importSubtitle")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFeedUrl("");
                  setRawJson(EXAMPLE_CATALOG_JSON);
                }}
                className="min-h-11 px-3.5 rounded-lg border border-[var(--border)] hover:border-[#8B5CF6] text-xs font-semibold text-[var(--ink)] cursor-pointer"
              >
                {t("loadExampleJson")}
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="catalog-feed-url"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("feedUrlLabel")}
              </label>
              <input
                id="catalog-feed-url"
                type="url"
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
                placeholder="https://api.your-distributor.com/v1/catalog.json"
                className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="catalog-header-name"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {t("authHeaderNameLabel")}
                </label>
                <input
                  id="catalog-header-name"
                  type="text"
                  value={authHeaderName}
                  onChange={(e) => setAuthHeaderName(e.target.value)}
                  placeholder="Authorization or x-api-key"
                  className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="catalog-header-value"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {t("authHeaderValueLabel")}
                </label>
                <input
                  id="catalog-header-value"
                  type="password"
                  value={authHeaderValue}
                  onChange={(e) => setAuthHeaderValue(e.target.value)}
                  placeholder="Bearer your-token"
                  className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="catalog-raw-json"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("rawJsonLabel")}
              </label>
              <textarea
                id="catalog-raw-json"
                rows={7}
                value={rawJson}
                onChange={(e) => setRawJson(e.target.value)}
                placeholder='{"products":[{"titleEn":"...","category":"gift_cards","priceUsd":25,"fulfillmentMode":"instant_code"}]}'
                className="w-full px-3.5 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-xs text-[var(--ink)]"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-2.5 text-sm text-[var(--ink)] cursor-pointer min-h-11">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="w-4 h-4 accent-[#7C3AED]"
                />
                <span>{t("replaceExistingLabel")}</span>
              </label>

              <button
                type="submit"
                disabled={importing}
                className="min-h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer shrink-0"
              >
                <CloudArrowDown size={16} weight="bold" aria-hidden="true" />
                <span>{importing ? t("importing") : t("importButton")}</span>
              </button>
            </div>
          </form>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--ink)]">
              {t("catalogListTitle")} ({catalog.length})
            </h2>
            <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--surface-subtle)] text-[var(--ink)]">
                  <tr>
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
                  {catalog.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-3 font-semibold text-[var(--ink)]">
                        <div>{item.titleEn}</div>
                        <div className="font-mono-code text-xs text-[var(--ink-muted)] font-normal">
                          {item.slug}
                        </div>
                        {item.slug.startsWith("canboso-") && item.descriptionEn !== item.titleEn && (
                          <details className="text-sm font-normal text-[var(--ink-muted)]">
                            <summary className="min-h-11 cursor-pointer content-center">
                              {t("reviewDescription")}
                            </summary>
                            <p className="max-h-60 max-w-sm overflow-auto whitespace-pre-wrap break-words">
                              {item.descriptionEn}
                            </p>
                          </details>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">
                        {item.category}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-semibold">
                        {formatPriceUsdt(item.priceCents)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[var(--ink-muted)]">
                        {item.externalStock !== null ? item.externalStock : "-"}
                      </td>
                      <td className="px-4 py-3 text-[var(--ink-muted)]">
                        {item.fulfillmentMode}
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
                          disabled={busyId === item.id}
                          onClick={() => handleToggleActive(item)}
                          className="min-h-11 px-3.5 rounded-lg border border-[var(--border)] hover:border-[#8B5CF6] text-xs font-semibold text-[var(--ink)] cursor-pointer"
                        >
                          {item.active ? t("hideAction") : t("activateAction")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
