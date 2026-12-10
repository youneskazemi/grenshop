"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowsClockwise,
  CloudArrowDown,
  LinkBreak,
  Package,
  Wallet,
} from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import type { PublicCatalogFeedConfig } from "@/lib/catalog-sync";
import { formatPriceUsdt } from "@/lib/format";
import {
  AdminCatalogTable,
  type AdminCatalogRow,
} from "./AdminCatalogTable";

export type { AdminCatalogRow };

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

export interface AdminWalletUserRow {
  id: string;
  name: string;
  email: string;
  telegramUsername: string | null;
  walletBalanceCents: number;
}

export interface AdminWalletTxRow {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  type: string;
  amountCents: number;
  balanceAfterCents: number;
  orderId: string | null;
  note: string | null;
  createdAt: string;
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
  initialWalletUsers,
  initialWalletLedger,
}: {
  initialOrders: AdminOrderRow[];
  initialInventory: AdminInventoryRow[];
  initialCatalog: AdminCatalogRow[];
  initialFeedConfig: PublicCatalogFeedConfig | null;
  initialWalletUsers: AdminWalletUserRow[];
  initialWalletLedger: AdminWalletTxRow[];
}) {
  const t = useTranslations("admin");
  const tCheckout = useTranslations("checkout");
  const tWallet = useTranslations("wallet");

  const [tab, setTab] = useState<"queue" | "inventory" | "catalog" | "wallets">(
    "queue"
  );
  const [orders, setOrders] = useState<AdminOrderRow[]>(initialOrders);
  const [inventory, setInventory] =
    useState<AdminInventoryRow[]>(initialInventory);
  const [catalog, setCatalog] = useState<AdminCatalogRow[]>(initialCatalog);
  const [walletUsers, setWalletUsers] =
    useState<AdminWalletUserRow[]>(initialWalletUsers);
  const [walletLedger, setWalletLedger] =
    useState<AdminWalletTxRow[]>(initialWalletLedger);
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

  const [walletEmail, setWalletEmail] = useState("");
  const [walletDirection, setWalletDirection] = useState<"credit" | "debit">(
    "credit"
  );
  const [walletAmountUsd, setWalletAmountUsd] = useState("");
  const [walletNote, setWalletNote] = useState("");
  const [walletBusy, setWalletBusy] = useState(false);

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
    const [oRes, iRes, cRes, sRes, wRes] = await Promise.all([
      fetch("/api/admin/orders", { cache: "no-store" }),
      fetch("/api/admin/inventory", { cache: "no-store" }),
      fetch("/api/admin/catalog", { cache: "no-store" }),
      fetch("/api/admin/catalog/sync", { cache: "no-store" }),
      fetch("/api/admin/wallet", { cache: "no-store" }),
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
    if (wRes.ok) {
      const wData = (await wRes.json()) as {
        users: AdminWalletUserRow[];
        transactions: AdminWalletTxRow[];
      };
      setWalletUsers(wData.users);
      setWalletLedger(wData.transactions);
    }
  };

  const handleRefundToWallet = async (ord: AdminOrderRow) => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        t("refundConfirm", {
          amount: formatPriceUsdt(ord.totalPriceCents),
          orderNumber: ord.orderNumber,
        })
      )
    ) {
      return;
    }

    setBusyId(ord.id);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/orders/${ord.id}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || t("refundFailed"));
      } else {
        await reloadAdminData();
        setFeedback(t("refundSuccess"));
      }
    } catch {
      setErrorMsg(t("refundFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const handleAdminWalletAdjust = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);

    const amountUsd = Number(walletAmountUsd);
    if (
      !walletEmail.trim() ||
      !Number.isFinite(amountUsd) ||
      amountUsd < 0.01 ||
      !walletNote.trim()
    ) {
      setErrorMsg("Enter a valid customer email, amount, and audit note.");
      return;
    }

    setWalletBusy(true);
    try {
      const res = await fetch("/api/admin/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: walletEmail.trim(),
          direction: walletDirection,
          amountUsd,
          note: walletNote.trim(),
        }),
      });
      const data = (await res.json()) as {
        balanceCents?: number;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to adjust wallet balance");
      } else {
        setWalletAmountUsd("");
        setWalletNote("");
        await reloadAdminData();
        setFeedback(
          t("walletAdjustSuccess", {
            balance: formatPriceUsdt(data.balanceCents ?? 0),
          })
        );
      }
    } catch {
      setErrorMsg("Failed to adjust wallet balance");
    } finally {
      setWalletBusy(false);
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
          <button
            type="button"
            role="tab"
            aria-selected={tab === "wallets"}
            onClick={() => setTab("wallets")}
            className={`min-h-11 px-4 rounded-md text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === "wallets"
                ? "bg-[var(--surface)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
            }`}
          >
            <Wallet size={16} weight="duotone" aria-hidden="true" />
            <span>{t("tabWallets")}</span>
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
                    <th className="px-4 py-3 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {orders.map((ord) => {
                    const canRefund =
                      ord.paymentStatus === "confirmed" ||
                      ord.paymentStatus === "overpaid";
                    return (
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
                        <td className="px-4 py-3">
                          {canRefund ? (
                            <button
                              type="button"
                              disabled={busyId === ord.id}
                              onClick={() => handleRefundToWallet(ord)}
                              className="min-h-11 px-3 rounded-lg border border-[var(--border)] hover:border-[#8B5CF6] disabled:opacity-50 text-xs font-semibold text-[var(--ink)] cursor-pointer whitespace-nowrap"
                            >
                              {t("refundToWallet")}
                            </button>
                          ) : (
                            <span className="text-xs text-[var(--ink-muted)]">
                              -
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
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

          <AdminCatalogTable
            catalog={catalog}
            liveSyncEnabled={Boolean(feedConfig?.enabled)}
            busyId={busyId}
            onToggleActive={handleToggleActive}
            onBulkComplete={async (message) => {
              await reloadAdminData();
              setErrorMsg(null);
              setFeedback(message);
            }}
            onError={(message) => {
              setFeedback(null);
              setErrorMsg(message);
            }}
          />
        </div>
      )}

      {tab === "wallets" && (
        <div className="space-y-8">
          <form
            onSubmit={handleAdminWalletAdjust}
            noValidate
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4"
          >
            <div>
              <h2 className="text-lg font-bold text-[var(--ink)]">
                {t("walletAdjustTitle")}
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                {t("walletAdjustSubtitle")}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-wallet-email"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {t("walletEmailLabel")}
                </label>
                <input
                  id="admin-wallet-email"
                  type="email"
                  required
                  value={walletEmail}
                  onChange={(e) => setWalletEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-wallet-direction"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {t("walletDirectionLabel")}
                </label>
                <select
                  id="admin-wallet-direction"
                  value={walletDirection}
                  onChange={(e) =>
                    setWalletDirection(e.target.value as "credit" | "debit")
                  }
                  className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                >
                  <option value="credit">{t("walletDirectionCredit")}</option>
                  <option value="debit">{t("walletDirectionDebit")}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-wallet-amount"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {t("walletAmountLabel")}
                </label>
                <input
                  id="admin-wallet-amount"
                  type="number"
                  min={0.01}
                  max={10000}
                  step="0.01"
                  required
                  value={walletAmountUsd}
                  onChange={(e) => setWalletAmountUsd(e.target.value)}
                  placeholder="10.00"
                  className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-wallet-note"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {t("walletNoteLabel")}
                </label>
                <input
                  id="admin-wallet-note"
                  type="text"
                  required
                  value={walletNote}
                  onChange={(e) => setWalletNote(e.target.value)}
                  placeholder={t("walletNotePlaceholder")}
                  className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={walletBusy}
                className="min-h-11 px-5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {walletBusy ? t("walletAdjusting") : t("walletAdjustButton")}
              </button>
            </div>
          </form>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--ink)]">
              {t("walletBalancesTitle")} ({walletUsers.length})
            </h2>
            <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--surface-subtle)] text-[var(--ink)]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">User</th>
                    <th className="px-4 py-3 font-semibold">Email</th>
                    <th className="px-4 py-3 font-semibold">Telegram</th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Balance
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {walletUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-medium text-[var(--ink)]">
                        {u.name}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setWalletEmail(u.email)}
                          className="text-xs font-mono-code text-[var(--violet-ink)] hover:underline cursor-pointer"
                        >
                          {u.email}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--ink-muted)]">
                        {u.telegramUsername ? `@${u.telegramUsername}` : "-"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-code font-bold tabular-nums">
                        {formatPriceUsdt(u.walletBalanceCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--ink)]">
              {t("walletLedgerTitle")}
            </h2>
            <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--surface-subtle)] text-[var(--ink)]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Note</th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Amount
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      After
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {walletLedger.map((tx) => {
                    const isCredit = tx.amountCents > 0;
                    return (
                      <tr key={tx.id}>
                        <td className="px-4 py-3 text-xs text-[var(--ink-muted)] whitespace-nowrap">
                          {new Date(tx.createdAt).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-xs font-mono-code text-[var(--ink)]">
                          {tx.userEmail}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          {tWallet(`types.${tx.type}`)}
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--ink-muted)]">
                          {tx.note || "-"}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono-code font-semibold tabular-nums whitespace-nowrap ${
                            isCredit
                              ? "text-[var(--mint-ink)]"
                              : "text-[var(--ink)]"
                          }`}
                        >
                          {isCredit ? "+" : "-"}
                          {formatPriceUsdt(Math.abs(tx.amountCents))}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-code tabular-nums text-[var(--ink-muted)] whitespace-nowrap">
                          {formatPriceUsdt(tx.balanceAfterCents)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
