"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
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
import { NetworkIcon } from "@/components/NetworkIcon";
import { useCopyToast } from "@/components/ToastProvider";
import { useRouter } from "@/i18n/navigation";
import type {
  PaymentStatus,
  UsdtNetwork,
  WalletTransactionType,
} from "@/db/schema";
import { formatPriceUsdt } from "@/lib/format";
import {
  formatNetworkDisplay,
  type PaymentMethodDTO,
} from "@/lib/payments/presets";

export interface WalletTopupRow {
  id: string;
  referenceNumber: string;
  amountCents: number;
  currency: string;
  network: UsdtNetwork;
  payAddress: string;
  payAmount: string;
  status: PaymentStatus;
  creditedAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface WalletTransactionRow {
  id: string;
  type: WalletTransactionType;
  amountCents: number;
  balanceAfterCents: number;
  orderId: string | null;
  topupId: string | null;
  note: string | null;
  createdAt: string;
}

const PRESET_AMOUNTS = [5, 10, 25, 50, 100];

export function WalletClient({
  initialBalanceCents,
  initialTransactions,
  initialTopups,
  initialActiveInvoice,
  paymentMethods,
  isSandbox,
}: {
  initialBalanceCents: number;
  initialTransactions: WalletTransactionRow[];
  initialTopups: WalletTopupRow[];
  initialActiveInvoice: { topup: WalletTopupRow; qrSvg: string } | null;
  paymentMethods: PaymentMethodDTO[];
  isSandbox: boolean;
}) {
  const t = useTranslations("wallet");
  const tCheckout = useTranslations("checkout");
  const router = useRouter();

  const [balanceCents, setBalanceCents] = useState(initialBalanceCents);
  const [transactions, setTransactions] =
    useState<WalletTransactionRow[]>(initialTransactions);
  const [topups, setTopups] = useState<WalletTopupRow[]>(initialTopups);

  const [amountInput, setAmountInput] = useState("25");
  const [selectedMethodId, setSelectedMethodId] = useState<string>(
    paymentMethods[0]?.id ?? ""
  );
  const selectedMethod =
    paymentMethods.find((m) => m.id === selectedMethodId) ??
    paymentMethods[0] ??
    null;
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [activeInvoice, setActiveInvoice] = useState<{
    topup: WalletTopupRow;
    qrSvg: string;
  } | null>(initialActiveInvoice);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [simLoading, setSimLoading] = useState<string | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    initialActiveInvoice
      ? Math.max(
          0,
          Math.floor(
            (new Date(initialActiveInvoice.topup.expiresAt).getTime() -
              Date.now()) /
              1000
          )
        )
      : 0
  );

  const refreshWallet = useCallback(async () => {
    try {
      const res = await fetch("/api/wallet", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        balanceCents: number;
        transactions: WalletTransactionRow[];
        topups: WalletTopupRow[];
      };
      setBalanceCents(data.balanceCents);
      setTransactions(data.transactions);
      setTopups(data.topups);

      setActiveInvoice((prev) => {
        if (!prev) return prev;
        const updated = data.topups.find((x) => x.id === prev.topup.id);
        return updated ? { ...prev, topup: updated } : prev;
      });
    } catch {
      // Ignore transient poll errors.
    }
  }, []);

  useEffect(() => {
    const activeStatus = activeInvoice?.topup.status;
    if (
      !activeInvoice ||
      activeStatus === "confirmed" ||
      activeStatus === "overpaid" ||
      activeStatus === "expired"
    ) {
      return;
    }

    const timer = setInterval(() => {
      void refreshWallet();
    }, 5000);
    return () => clearInterval(timer);
  }, [activeInvoice, refreshWallet]);

  useEffect(() => {
    if (!activeInvoice) {
      setSecondsLeft(0);
      return;
    }
    const update = () => {
      setSecondsLeft(
        Math.max(
          0,
          Math.floor(
            (new Date(activeInvoice.topup.expiresAt).getTime() - Date.now()) /
              1000
          )
        )
      );
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [activeInvoice]);

  const handleCreateTopup = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const amountUsd = Number(amountInput);
    if (!Number.isFinite(amountUsd) || amountUsd < 1 || amountUsd > 10_000) {
      setFormError(t("errorInvalidAmount"));
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;

      if (!selectedMethod) {
        setFormError(t("noCryptoMethods"));
        setSubmitting(false);
        return;
      }

      const res = await fetch("/api/wallet/topups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountUsd,
          paymentMethodId: selectedMethod.id,
          network: selectedMethod.network,
          idempotencyKey,
        }),
      });

      const data = (await res.json()) as {
        topup?: WalletTopupRow;
        qrSvg?: string;
        error?: string;
      };

      if (!res.ok || !data.topup || !data.qrSvg) {
        setFormError(data.error || t("errorGeneric"));
        return;
      }

      setActiveInvoice({ topup: data.topup, qrSvg: data.qrSvg });
      await refreshWallet();
    } catch {
      setFormError(t("errorGeneric"));
    } finally {
      setSubmitting(false);
    }
  };

  const simulateTopup = async (status: "confirmed" | "underpaid" | "expired") => {
    if (!activeInvoice) return;
    setSimError(null);
    setSimLoading(status);
    try {
      const res = await fetch("/api/webhooks/sandbox/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: activeInvoice.topup.id, status }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        setSimError(err.error || "Simulation failed");
      } else {
        await refreshWallet();
        router.refresh();
      }
    } catch {
      setSimError("Simulation request failed");
    } finally {
      setSimLoading(null);
    }
  };

  const copyWithToast = useCopyToast();
  const copyAddress = async (addr: string) => {
    if (!(await copyWithToast(addr))) return;
    setCopiedAddr(true);
    window.setTimeout(() => setCopiedAddr(false), 2000);
  };

  const formatTimer = (sec: number) => {
    if (sec <= 0) return tCheckout("expiredText");
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const invoiceSettled =
    activeInvoice?.topup.status === "confirmed" ||
    activeInvoice?.topup.status === "overpaid";

  return (
    <div className="space-y-8">
      {/* Balance + Top-up Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-xl border border-[var(--border)] bg-[#111827] text-white p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-gray-300">
            <Wallet size={16} weight="duotone" className="text-[#A78BFA]" aria-hidden="true" />
            <span>{t("balanceLabel")}</span>
          </div>
          <div className="text-3xl sm:text-4xl font-bold font-mono-code tabular-nums">
            {formatPriceUsdt(balanceCents)}
          </div>
          <p className="text-xs text-gray-300 leading-relaxed">
            {t("subtitle")}
          </p>
        </div>

        <form
          onSubmit={handleCreateTopup}
          noValidate
          className="lg:col-span-7 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5"
        >
          <h2 className="text-lg font-bold text-[var(--ink)]">
            {t("topupTitle")}
          </h2>

          <div className="space-y-2">
            <label
              htmlFor="wallet-topup-amount"
              className="block text-sm font-semibold text-[var(--ink)]"
            >
              {t("amountLabel")}
            </label>
            <div className="flex flex-wrap gap-2">
              {PRESET_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmountInput(String(preset))}
                  className={`min-h-11 px-3.5 rounded-lg border text-xs font-semibold tabular-nums cursor-pointer transition-colors ${
                    Number(amountInput) === preset
                      ? "border-[#7C3AED] bg-[#7C3AED]/10 text-[var(--ink)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[#8B5CF6]"
                  }`}
                >
                  ${preset} USDT
                </button>
              ))}
            </div>
            <input
              id="wallet-topup-amount"
              type="number"
              min={1}
              max={10000}
              step="0.01"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
            />
            <p className="text-xs text-[var(--ink-muted)]">{t("amountHint")}</p>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-[var(--ink)]">
              {t("networkLabel")}
            </legend>
            {paymentMethods.length === 0 ? (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--warning-bg)] text-[var(--warning-ink)] px-3.5 py-3 text-xs sm:text-sm">
                {t("noCryptoMethods")}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {paymentMethods.map((opt) => {
                  const selected = selectedMethod?.id === opt.id;
                  return (
                    <label
                      key={opt.id}
                      className={`min-h-12 px-3.5 py-2.5 rounded-lg border flex items-center gap-2.5 cursor-pointer transition-colors ${
                        selected
                          ? "border-[#7C3AED] bg-[#7C3AED]/10 text-[var(--ink)]"
                          : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[#8B5CF6]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="wallet-network"
                        value={opt.id}
                        checked={selected}
                        onChange={() => setSelectedMethodId(opt.id)}
                        className="sr-only"
                      />
                      <NetworkIcon network={opt.network} />
                      <span className="flex flex-col">
                        <span className="font-mono-code text-sm font-semibold">
                          {opt.label}
                        </span>
                        {opt.networkHint && (
                          <span className="text-xs text-[var(--ink-muted)]">
                            {opt.networkHint}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>

          {formError && (
            <div
              role="alert"
              className="rounded-lg bg-[var(--danger-bg)] text-[var(--danger)] px-3.5 py-2.5 text-sm font-medium"
            >
              {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !selectedMethod}
            className="w-full min-h-11 px-5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
          >
            {submitting ? t("creatingInvoice") : t("createInvoice")}
          </button>
        </form>
      </div>

      {/* Active Deposit Invoice */}
      {activeInvoice && (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border)]">
            <h2 className="text-lg font-bold text-[var(--ink)]">
              {t("activeInvoiceTitle", {
                ref: activeInvoice.topup.referenceNumber,
              })}
            </h2>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[var(--ink)]">
                {invoiceSettled ? (
                  <CheckCircle
                    size={16}
                    weight="duotone"
                    className="text-[var(--mint-ink)]"
                    aria-hidden="true"
                  />
                ) : (
                  <Clock
                    size={16}
                    weight="duotone"
                    className="text-[var(--ink-muted)]"
                    aria-hidden="true"
                  />
                )}
                <span>{tCheckout(`states.${activeInvoice.topup.status}`)}</span>
              </span>
              {!invoiceSettled && (
                <span className="font-mono-code px-2.5 py-1 rounded bg-[var(--surface-subtle)] text-[var(--ink)] tabular-nums">
                  {formatTimer(secondsLeft)}
                </span>
              )}
            </div>
          </div>

          {invoiceSettled && (
            <div className="rounded-xl border border-[#2DD4BF] bg-[var(--mint-bg)] p-4 text-sm font-semibold text-[var(--mint-ink)] flex items-center gap-2">
              <CheckCircle size={18} weight="duotone" aria-hidden="true" />
              <span>{t("creditedBanner")}</span>
            </div>
          )}

          {activeInvoice.topup.status === "expired" && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--danger-bg)] p-4 text-sm font-medium text-[var(--danger)]">
              {t("expiredBanner")}
            </div>
          )}

          {activeInvoice.topup.status === "underpaid" && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--warning-bg)] p-4 text-sm font-medium text-[var(--warning-ink)] flex items-start gap-2">
              <Warning
                size={18}
                weight="duotone"
                className="shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                {t("underpaidBanner", {
                  ref: activeInvoice.topup.referenceNumber,
                })}
              </span>
            </div>
          )}

          {!invoiceSettled && activeInvoice.topup.status !== "expired" && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-4 flex justify-center">
                <div
                  className="w-44 h-44 p-2 rounded-xl border border-[var(--border)] bg-white"
                  aria-label="USDT deposit QR code"
                  dangerouslySetInnerHTML={{ __html: activeInvoice.qrSvg }}
                />
              </div>

              <div className="md:col-span-8 space-y-4">
                <div>
                  <div className="text-xs font-medium text-[var(--ink-muted)]">
                    {tCheckout("sendExact")}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-2xl font-bold font-mono-code text-[var(--ink)] tabular-nums mt-0.5">
                    <span>
                      {activeInvoice.topup.payAmount} {activeInvoice.topup.currency}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-sm">
                      <NetworkIcon network={activeInvoice.topup.network} />
                      {formatNetworkDisplay(activeInvoice.topup.network)}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-[var(--ink-muted)]">
                    {tCheckout("addressLabel")}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <code className="flex-1 px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-xs sm:text-sm text-[var(--ink)] break-all">
                      {activeInvoice.topup.payAddress}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyAddress(activeInvoice.topup.payAddress)}
                      className="min-h-11 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      {copiedAddr ? (
                        <Check size={16} weight="bold" aria-hidden="true" />
                      ) : (
                        <Copy size={16} weight="bold" aria-hidden="true" />
                      )}
                      <span>
                        {copiedAddr
                          ? tCheckout("copied")
                          : tCheckout("copyAddress")}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-[var(--ink-muted)]">
                    {tCheckout("pollNote")}
                  </span>
                  <button
                    type="button"
                    onClick={refreshWallet}
                    className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] text-xs font-semibold text-[var(--ink)] hover:border-[#8B5CF6] cursor-pointer"
                  >
                    <ArrowsClockwise size={14} weight="bold" aria-hidden="true" />
                    <span>{tCheckout("refreshStatus")}</span>
                  </button>
                </div>

                {isSandbox && (
                  <div className="pt-3 border-t border-[var(--border)] space-y-2">
                    <div className="text-xs font-bold text-[var(--ink)]">
                      {tCheckout("sandboxTitle")}
                    </div>
                    {simError && (
                      <div className="text-xs text-[var(--danger)]">
                        {simError}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={simLoading !== null}
                        onClick={() => simulateTopup("confirmed")}
                        className="min-h-11 px-3.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                      >
                        {tCheckout("simConfirm")}
                      </button>
                      <button
                        type="button"
                        disabled={simLoading !== null}
                        onClick={() => simulateTopup("underpaid")}
                        className="min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[#8B5CF6] text-[var(--ink)] text-xs font-semibold cursor-pointer"
                      >
                        {tCheckout("simUnderpaid")}
                      </button>
                      <button
                        type="button"
                        disabled={simLoading !== null}
                        onClick={() => simulateTopup("expired")}
                        className="min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[#8B5CF6] text-[var(--ink)] text-xs font-semibold cursor-pointer"
                      >
                        {tCheckout("simExpired")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Transaction History */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-[var(--ink)]">
          {t("historyTitle")}
        </h2>
        {transactions.length === 0 ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-muted)]">
            {t("emptyHistory")}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--surface-subtle)] text-[var(--ink)]">
                <tr>
                  <th className="px-4 py-3 font-semibold">{t("colDate")}</th>
                  <th className="px-4 py-3 font-semibold">{t("colType")}</th>
                  <th className="px-4 py-3 font-semibold">{t("colNote")}</th>
                  <th className="px-4 py-3 font-semibold text-right">
                    {t("colAmount")}
                  </th>
                  <th className="px-4 py-3 font-semibold text-right">
                    {t("colBalanceAfter")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {transactions.map((tx) => {
                  const isCredit = tx.amountCents > 0;
                  return (
                    <tr key={tx.id}>
                      <td className="px-4 py-3 text-xs text-[var(--ink-muted)] whitespace-nowrap">
                        {new Date(tx.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-medium text-[var(--ink)] whitespace-nowrap">
                        {t(`types.${tx.type}`)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--ink-muted)]">
                        {tx.note || "-"}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono-code font-semibold tabular-nums whitespace-nowrap ${
                          isCredit ? "text-[var(--mint-ink)]" : "text-[var(--ink)]"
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
        )}
      </section>

      {/* Recent Top-ups */}
      {topups.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-[var(--ink)]">
            {t("pendingTopupsTitle")}
          </h2>
          <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--surface-subtle)] text-[var(--ink)]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Ref</th>
                  <th className="px-4 py-3 font-semibold">Network</th>
                  <th className="px-4 py-3 font-semibold">Amount</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {topups.map((tp) => (
                  <tr key={tp.id}>
                    <td className="px-4 py-3 font-mono-code font-semibold text-[var(--ink)]">
                      {tp.referenceNumber}
                    </td>
                    <td className="px-4 py-3 font-mono-code text-xs text-[var(--ink-muted)]">
                      {tp.currency} · {formatNetworkDisplay(tp.network)}
                    </td>
                    <td className="px-4 py-3 font-mono-code font-semibold tabular-nums">
                      {formatPriceUsdt(tp.amountCents)}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      {tCheckout(`states.${tp.status}`)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--ink-muted)] whitespace-nowrap">
                      {new Date(tp.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
