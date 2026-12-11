"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowsClockwise,
  Check,
  CheckCircle,
  Clock,
  Copy,
  Wallet,
  Warning,
} from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import type {
  FulfillmentStatus,
  OrderNetwork,
  OrderPaymentProvider,
  OrderSupplierInputs,
  PaymentStatus,
} from "@/db/schema";
import { NetworkIcon } from "@/components/NetworkIcon";
import { formatNetworkDisplay } from "@/lib/payments/presets";
import {
  getPublicTelegramSupportHandle,
  getPublicTelegramSupportUrl,
} from "@/lib/public-links";

interface CheckoutOrderData {
  id: string;
  orderNumber: string;
  customerEmail: string;
  quantity: number;
  totalPriceCents: number;
  currency?: string;
  network: OrderNetwork;
  paymentProvider: OrderPaymentProvider;
  payAddress: string;
  payAmount: string;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  deliveredPayload: string | null;
  supplierProvider?: string | null;
  supplierOrderCode?: string | null;
  supplierOrderStatus?: string | null;
  supplierInputs?: OrderSupplierInputs | null;
  expiresAt: string;
}

interface CheckoutProductData {
  titleEn: string;
  titlePt: string;
  region: string;
  denomination: string;
  fulfillmentMode: "instant_code" | "manual_queue";
}

export function CheckoutClient({
  initialOrder,
  product,
  locale,
  qrSvg,
  emailQuery,
  isSandbox,
}: {
  initialOrder: CheckoutOrderData;
  product: CheckoutProductData;
  locale: string;
  qrSvg: string;
  emailQuery?: string;
  isSandbox: boolean;
}) {
  const t = useTranslations("checkout");
  const isPt = locale === "pt-BR";

  const [order, setOrder] = useState<CheckoutOrderData>(initialOrder);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [simLoading, setSimLoading] = useState<string | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.floor((new Date(initialOrder.expiresAt).getTime() - Date.now()) / 1000))
  );

  const fetchLatest = useCallback(async () => {
    try {
      const url = emailQuery
        ? `/api/orders/${order.id}?email=${encodeURIComponent(emailQuery)}`
        : `/api/orders/${order.id}`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { order?: CheckoutOrderData };
      if (data.order) {
        setOrder(data.order);
      }
    } catch {
      // Ignore transient poll errors.
    }
  }, [order.id, emailQuery]);

  useEffect(() => {
    if (
      order.fulfillmentStatus === "fulfilled" ||
      order.paymentStatus === "expired" ||
      order.paymentStatus === "refunded"
    ) {
      return;
    }
    const timer = setInterval(() => {
      fetchLatest();
    }, 5000);
    return () => clearInterval(timer);
  }, [fetchLatest, order.fulfillmentStatus, order.paymentStatus]);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft(
        Math.max(0, Math.floor((new Date(order.expiresAt).getTime() - Date.now()) / 1000))
      );
    }, 1000);
    return () => clearInterval(timer);
  }, [order.expiresAt]);

  const copyText = async (value: string, target: "addr" | "code") => {
    try {
      await navigator.clipboard.writeText(value);
      if (target === "addr") {
        setCopiedAddr(true);
        setTimeout(() => setCopiedAddr(false), 2000);
      } else {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      }
    } catch {
      // Clipboard unavailable.
    }
  };

  const simulatePayment = async (status: "confirmed" | "underpaid" | "expired") => {
    setSimError(null);
    setSimLoading(status);
    try {
      const res = await fetch("/api/webhooks/sandbox/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, status }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        setSimError(err.error || "Simulation failed");
      } else {
        await fetchLatest();
      }
    } catch {
      setSimError("Simulation request failed");
    } finally {
      setSimLoading(null);
    }
  };

  const formatTimer = (sec: number) => {
    if (sec <= 0) return t("expiredText");
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const isSettled =
    order.paymentStatus === "confirmed" || order.paymentStatus === "overpaid";
  const isRefunded = order.paymentStatus === "refunded";
  const productTitle = isPt ? product.titlePt : product.titleEn;
  const orderToken = order.currency ?? "USDT";
  const supportHandle = getPublicTelegramSupportHandle();
  const supportUrl = getPublicTelegramSupportUrl();

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border)]">
          <div>
            <h1 className="text-2xl font-bold text-[var(--ink)]">
              {t("title")}
            </h1>
            <p className="text-sm text-[var(--ink-muted)] mt-1">
              {productTitle} ({product.region}, x{order.quantity})
            </p>
          </div>
          <div className="font-mono-code text-sm font-semibold px-3 py-1.5 rounded-lg bg-[var(--surface-subtle)] text-[var(--ink)]">
            {t("orderNumberLabel")}: {order.orderNumber}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">{t("statusLabel")}</div>
            <div className="mt-1 font-semibold flex items-center gap-1.5 text-[var(--ink)]">
              {isSettled ? (
                <CheckCircle size={16} weight="duotone" className="text-[var(--mint-ink)]" aria-hidden="true" />
              ) : (
                <Clock size={16} weight="duotone" className="text-[var(--ink-muted)]" aria-hidden="true" />
              )}
              <span>{t(`states.${order.paymentStatus}`)}</span>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">{t("fulfillmentLabel")}</div>
            <div className="mt-1 font-semibold text-[var(--ink)]">
              {t(`states.${order.fulfillmentStatus}`)}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">{t("expiresLabel")}</div>
            <div className="mt-1 font-mono-code font-semibold text-[var(--ink)] tabular-nums">
              {isSettled || isRefunded
                ? t(`states.${order.paymentStatus}`)
                : formatTimer(secondsLeft)}
            </div>
          </div>
        </div>

        {order.fulfillmentStatus === "fulfilled" && order.deliveredPayload && (
          <div className="rounded-xl border border-[#2DD4BF] bg-[var(--mint-bg)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="text-base font-bold text-[var(--mint-ink)] flex items-center gap-2">
                <CheckCircle size={20} weight="duotone" aria-hidden="true" />
                <span>{t("vaultTitle")}</span>
              </h2>
              <button
                type="button"
                onClick={() => copyText(order.deliveredPayload!, "code")}
                className="min-h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#111827] text-white text-xs font-semibold cursor-pointer"
              >
                {copiedCode ? (
                  <Check size={14} weight="bold" aria-hidden="true" />
                ) : (
                  <Copy size={14} weight="bold" aria-hidden="true" />
                )}
                <span>{copiedCode ? t("copied") : t("copyCode")}</span>
              </button>
            </div>
            <pre className="p-3.5 rounded-lg bg-[#111827] text-[#5EEAD4] font-mono-code text-sm overflow-x-auto whitespace-pre-wrap break-all">
              {order.deliveredPayload}
            </pre>
          </div>
        )}

        {order.fulfillmentStatus === "manual_pending" && (
          <div className="rounded-xl border border-[#2DD4BF] bg-[var(--mint-bg)] p-4 text-sm font-medium text-[var(--mint-ink)] flex flex-wrap items-center justify-between gap-2">
            <span>
              {order.supplierProvider === "canboso" && order.supplierOrderCode
                ? t("supplierWaitingNote", { orderCode: order.supplierOrderCode })
                : order.supplierProvider === "canboso"
                  ? t("supplierProcessingNote")
                  : t("manualPendingNote")}
            </span>
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline hover:opacity-80 shrink-0"
            >
              {t("contactSupportLink", { handle: supportHandle })}
            </a>
          </div>
        )}

        {order.supplierInputs && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-1.5 text-xs">
            <div className="font-semibold text-[var(--ink)]">
              {t("supplierInputsTitle")}
            </div>
            {order.supplierInputs.customerEmail && (
              <div className="text-[var(--ink-muted)]">
                {t("supplierTargetEmail")}:{" "}
                <span className="font-mono-code text-[var(--ink)]">
                  {order.supplierInputs.customerEmail}
                </span>
              </div>
            )}
            {order.supplierInputs.slotMonths && (
              <div className="text-[var(--ink-muted)]">
                {t("supplierDuration")}:{" "}
                <span className="font-semibold text-[var(--ink)]">
                  {order.supplierInputs.slotMonths} mo
                </span>
              </div>
            )}
            {order.supplierInputs.customerAccounts &&
              order.supplierInputs.customerAccounts.length > 0 && (
                <div className="text-[var(--ink-muted)]">
                  {t("supplierUpgradeAccounts")}:{" "}
                  <span className="font-mono-code text-[var(--ink)]">
                    {order.supplierInputs.customerAccounts.join(", ")}
                  </span>
                </div>
              )}
          </div>
        )}

        {order.paymentStatus === "underpaid" && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--warning-bg)] p-4 text-sm font-medium text-[var(--warning-ink)] flex flex-wrap items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5">
              <Warning size={18} weight="duotone" className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{t("underpaidNote")}</span>
            </div>
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline hover:opacity-80 shrink-0"
            >
              {t("contactSupportLink", { handle: supportHandle })}
            </a>
          </div>
        )}

        {order.paymentStatus === "expired" && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--danger-bg)] p-4 text-sm font-medium text-[var(--danger)]">
            {t("expiredNote")}
          </div>
        )}

        {isRefunded && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-sm font-medium text-[var(--ink)] flex items-center gap-2">
            <Wallet size={18} weight="duotone" className="text-[var(--violet-ink)] shrink-0" aria-hidden="true" />
            <span>{t("refundedNote")}</span>
          </div>
        )}

        {!isSettled && !isRefunded && order.paymentStatus !== "expired" && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center pt-2">
            <div className="md:col-span-4 flex justify-center">
              <div
                className="w-44 h-44 p-2 rounded-xl border border-[var(--border)] bg-white"
                aria-label="USDT payment QR code"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            </div>

            <div className="md:col-span-8 space-y-4">
              <div>
                <div className="text-xs font-medium text-[var(--ink-muted)]">
                  {t("sendExact")}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-2xl font-bold font-mono-code text-[var(--ink)] tabular-nums mt-0.5">
                  <span>
                    {order.payAmount} {orderToken}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-sm">
                    {order.network === "WALLET" ? (
                      <>
                        <Wallet size={16} weight="duotone" aria-hidden="true" />
                        <span>{t("walletNetworkLabel")}</span>
                      </>
                    ) : (
                      <>
                        <NetworkIcon network={order.network} />
                        {formatNetworkDisplay(order.network)}
                      </>
                    )}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-medium text-[var(--ink-muted)]">
                  {t("addressLabel")}
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <code className="flex-1 px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-xs sm:text-sm text-[var(--ink)] break-all">
                    {order.payAddress}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(order.payAddress, "addr")}
                    className="min-h-11 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    {copiedAddr ? (
                      <Check size={16} weight="bold" aria-hidden="true" />
                    ) : (
                      <Copy size={16} weight="bold" aria-hidden="true" />
                    )}
                    <span>{copiedAddr ? t("copied") : t("copyAddress")}</span>
                  </button>
                </div>
              </div>

              <p className="text-xs text-[var(--ink-muted)]">
                {t("networkWarning", {
                  token: orderToken,
                  network: formatNetworkDisplay(order.network),
                })}
              </p>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-[var(--ink-muted)]">{t("pollNote")}</span>
                <button
                  type="button"
                  onClick={fetchLatest}
                  className="min-h-10 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] text-xs font-semibold text-[var(--ink)] hover:border-[#8B5CF6] cursor-pointer"
                >
                  <ArrowsClockwise size={14} weight="bold" aria-hidden="true" />
                  <span>{t("refreshStatus")}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {isSandbox &&
        !isRefunded &&
        order.paymentProvider === "sandbox" &&
        order.fulfillmentStatus !== "fulfilled" && (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--ink)]">
              {t("sandboxTitle")}
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              {t("sandboxSubtitle")}
            </p>
          </div>

          {simError && (
            <div className="text-xs font-medium text-[var(--danger)]">{simError}</div>
          )}

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={simLoading !== null}
              onClick={() => simulatePayment("confirmed")}
              className="min-h-11 px-4 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {t("simConfirm")}
            </button>
            <button
              type="button"
              disabled={simLoading !== null}
              onClick={() => simulatePayment("underpaid")}
              className="min-h-11 px-4 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[#8B5CF6] text-[var(--ink)] text-xs font-semibold cursor-pointer"
            >
              {t("simUnderpaid")}
            </button>
            <button
              type="button"
              disabled={simLoading !== null}
              onClick={() => simulatePayment("expired")}
              className="min-h-11 px-4 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[#8B5CF6] text-[var(--ink)] text-xs font-semibold cursor-pointer"
            >
              {t("simExpired")}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
