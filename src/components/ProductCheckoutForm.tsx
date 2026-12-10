"use client";

import { useState, type FormEvent } from "react";
import { Wallet } from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import type { UsdtNetwork } from "@/db/schema";
import { formatPriceUsdt } from "@/lib/format";
import { NetworkIcon } from "@/components/NetworkIcon";

interface ProductCheckoutFormProps {
  productId: string;
  unitPriceCents: number;
  fulfillmentMode: "instant_code" | "manual_queue";
  availableStock: number | null;
  defaultEmail?: string;
  walletBalanceCents?: number | null;
}

const NETWORK_OPTIONS: { id: UsdtNetwork; label: string; hint: string }[] = [
  { id: "BEP20", label: "USDT BEP20", hint: "BNB Smart Chain" },
  { id: "TRC20", label: "USDT TRC20", hint: "Tron" },
  { id: "ERC20", label: "USDT ERC20", hint: "Ethereum" },
  { id: "POLYGON", label: "USDT Polygon", hint: "Polygon PoS" },
];

export function ProductCheckoutForm({
  productId,
  unitPriceCents,
  fulfillmentMode,
  availableStock,
  defaultEmail = "",
  walletBalanceCents = null,
}: ProductCheckoutFormProps) {
  const t = useTranslations("product");
  const router = useRouter();

  const [email, setEmail] = useState(defaultEmail);
  const [quantity, setQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<"crypto" | "wallet">(
    walletBalanceCents !== null && walletBalanceCents >= unitPriceCents
      ? "wallet"
      : "crypto"
  );
  const [network, setNetwork] = useState<UsdtNetwork>("BEP20");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasFiniteStock = availableStock !== null;
  const maxQty = hasFiniteStock
    ? Math.max(0, Math.min(10, availableStock))
    : 10;
  const outOfStock = hasFiniteStock && maxQty === 0;
  const totalCents = unitPriceCents * quantity;
  const hasWallet = walletBalanceCents !== null;
  const walletShortfallCents = hasWallet
    ? Math.max(0, totalCents - walletBalanceCents)
    : 0;
  const walletInsufficient =
    paymentMethod === "wallet" && walletShortfallCents > 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError(t("errorMissingEmail"));
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          quantity,
          paymentMethod,
          ...(paymentMethod === "crypto" ? { network } : {}),
          customerEmail: trimmedEmail,
          idempotencyKey,
        }),
      });

      const data = (await res.json()) as {
        order?: { id: string };
        error?: string;
      };

      if (!res.ok || !data.order) {
        setError(data.error || t("errorGeneric"));
        setSubmitting(false);
        return;
      }

      router.push(
        `/checkout/${data.order.id}?email=${encodeURIComponent(trimmedEmail)}`
      );
    } catch {
      setError(t("errorGeneric"));
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5"
      noValidate
    >
      <h2 className="text-lg font-bold text-[var(--ink)]">
        {t("checkoutTitle")}
      </h2>

      <div className="space-y-1.5">
        <label
          htmlFor="checkout-email"
          className="block text-sm font-semibold text-[var(--ink)]"
        >
          {t("emailLabel")}
        </label>
        <input
          id="checkout-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t("emailPlaceholder")}
          className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
        />
        <p className="text-xs text-[var(--ink-muted)]">{t("emailHelp")}</p>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="checkout-quantity"
          className="block text-sm font-semibold text-[var(--ink)]"
        >
          {t("quantityLabel")}
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={outOfStock || quantity <= 1}
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            aria-label="Decrease quantity"
            className="min-h-11 min-w-11 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-bold text-[var(--ink)] disabled:opacity-40 cursor-pointer"
          >
            -
          </button>
          <input
            id="checkout-quantity"
            type="number"
            min={1}
            max={Math.max(1, maxQty)}
            value={quantity}
            disabled={outOfStock}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              if (!Number.isNaN(val)) {
                setQuantity(Math.min(Math.max(1, maxQty), Math.max(1, val)));
              }
            }}
            className="w-20 min-h-11 text-center rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-semibold tabular-nums text-[var(--ink)]"
          />
          <button
            type="button"
            disabled={outOfStock || quantity >= maxQty}
            onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
            aria-label="Increase quantity"
            className="min-h-11 min-w-11 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-bold text-[var(--ink)] disabled:opacity-40 cursor-pointer"
          >
            +
          </button>
        </div>
      </div>

      {hasWallet && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-[var(--ink)]">
            {t("paymentMethodLabel")}
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label
              className={`min-h-12 px-3.5 py-2.5 rounded-lg border flex flex-col justify-center cursor-pointer transition-colors ${
                paymentMethod === "crypto"
                  ? "border-[#7C3AED] bg-[#7C3AED]/10 text-[var(--ink)]"
                  : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[#8B5CF6]"
              }`}
            >
              <input
                type="radio"
                name="paymentMethod"
                value="crypto"
                checked={paymentMethod === "crypto"}
                onChange={() => setPaymentMethod("crypto")}
                className="sr-only"
              />
              <span className="text-sm font-semibold">
                {t("methodDirectCrypto")}
              </span>
              <span className="text-xs text-[var(--ink-muted)]">
                {t("methodDirectCryptoHint")}
              </span>
            </label>

            <label
              className={`min-h-12 px-3.5 py-2.5 rounded-lg border flex flex-col justify-center cursor-pointer transition-colors ${
                paymentMethod === "wallet"
                  ? "border-[#7C3AED] bg-[#7C3AED]/10 text-[var(--ink)]"
                  : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[#8B5CF6]"
              }`}
            >
              <input
                type="radio"
                name="paymentMethod"
                value="wallet"
                checked={paymentMethod === "wallet"}
                onChange={() => setPaymentMethod("wallet")}
                className="sr-only"
              />
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                <Wallet size={15} weight="duotone" aria-hidden="true" />
                <span>{t("methodWallet")}</span>
              </span>
              <span className="text-xs font-mono-code text-[var(--ink-muted)] tabular-nums">
                {formatPriceUsdt(walletBalanceCents)}
              </span>
            </label>
          </div>
        </fieldset>
      )}

      {paymentMethod === "crypto" ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-[var(--ink)]">
            {t("networkLabel")}
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {NETWORK_OPTIONS.map((opt) => {
              const selected = network === opt.id;
              return (
                <label
                  key={opt.id}
                  className={`min-h-12 px-3.5 py-2.5 rounded-lg border flex items-center gap-2.5 cursor-pointer transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#7C3AED] ${
                    selected
                      ? "border-[#7C3AED] bg-[#7C3AED]/10 text-[var(--ink)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[#8B5CF6]"
                  }`}
                >
                  <input
                    type="radio"
                    name="network"
                    value={opt.id}
                    checked={selected}
                    onChange={() => setNetwork(opt.id)}
                    className="sr-only"
                  />
                  <NetworkIcon network={opt.id} />
                  <span className="flex flex-col">
                    <span className="font-mono-code text-sm font-semibold">
                      {opt.label}
                    </span>
                    <span className="text-xs text-[var(--ink-muted)]">
                      {opt.hint}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        walletInsufficient && (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--warning-bg)] text-[var(--warning-ink)] px-3.5 py-3 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
            <span>
              {t("walletInsufficient", {
                shortfall: formatPriceUsdt(walletShortfallCents),
              })}
            </span>
            <Link
              href="/wallet"
              className="font-semibold underline hover:opacity-80"
            >
              {t("walletTopupLink")}
            </Link>
          </div>
        )
      )}

      <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between">
        <span className="text-sm font-medium text-[var(--ink-muted)]">
          {t("totalLabel")}
        </span>
        <span className="text-2xl font-bold text-[var(--ink)] tabular-nums">
          {formatPriceUsdt(totalCents)}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg bg-[var(--danger-bg)] text-[var(--danger)] px-3.5 py-2.5 text-sm font-medium"
        >
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || outOfStock || walletInsufficient}
        className="w-full min-h-12 px-5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white font-semibold text-sm transition-colors cursor-pointer"
      >
        {submitting
          ? t("submitting")
          : paymentMethod === "wallet"
            ? t("walletPayButton", { total: formatPriceUsdt(totalCents) })
            : t("submitButton")}
      </button>
    </form>
  );
}
