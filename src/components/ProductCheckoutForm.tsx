"use client";

import { useState, type FormEvent } from "react";
import { Wallet } from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import type {
  CanbosoProductType,
  OrderSupplierInputs,
  SupplierPurchaseRequirements,
} from "@/db/schema";
import { formatPriceUsdt } from "@/lib/format";
import type { PaymentMethodDTO } from "@/lib/payments/presets";
import { NetworkIcon } from "@/components/NetworkIcon";

interface ProductCheckoutFormProps {
  productId: string;
  unitPriceCents: number;
  fulfillmentMode: "instant_code" | "manual_queue";
  availableStock: number | null;
  defaultEmail?: string;
  walletBalanceCents?: number | null;
  paymentMethods: PaymentMethodDTO[];
  supplierProvider?: string | null;
  supplierProductId?: string | null;
  supplierProductType?: CanbosoProductType | null;
  purchaseRequirements?: SupplierPurchaseRequirements | null;
}

export function ProductCheckoutForm({
  productId,
  unitPriceCents,
  fulfillmentMode: _fulfillmentMode,
  availableStock,
  defaultEmail = "",
  walletBalanceCents = null,
  paymentMethods,
  supplierProvider = null,
  supplierProductId = null,
  supplierProductType = null,
  purchaseRequirements = null,
}: ProductCheckoutFormProps) {
  const t = useTranslations("product");
  const router = useRouter();

  const isCanboso = supplierProvider === "canboso";
  const req = purchaseRequirements ?? {};
  const fixedQuantity = isCanboso
    ? (req.quantityFixed ?? (supplierProductType === "slot" ? 1 : undefined))
    : undefined;
  const needsTargetEmail =
    isCanboso && Boolean(req.customerEmail || supplierProductType === "slot");
  const needsSlotMonths =
    isCanboso &&
    Boolean(req.slotMonths || supplierProductId === "slot_chatgpt_business");
  const allowedMonths =
    req.allowedMonths && req.allowedMonths.length > 0
      ? req.allowedMonths
      : [1, 3, 6, 12];
  const needsUpgradeAccounts =
    isCanboso &&
    Boolean(
      req.customerAccounts || supplierProductType === "upgrade_account"
    );

  const [email, setEmail] = useState(defaultEmail);
  const [targetEmail, setTargetEmail] = useState(defaultEmail);
  const [targetEmailDirty, setTargetEmailDirty] = useState(false);
  const [slotMonths, setSlotMonths] = useState<number>(allowedMonths[0] ?? 1);
  const [quantity, setQuantity] = useState(fixedQuantity ?? 1);
  const [upgradeAccounts, setUpgradeAccounts] = useState<string[]>([""]);

  const effectiveMultiplier = needsSlotMonths ? slotMonths : 1;
  const initialTotalCents = unitPriceCents * (fixedQuantity ?? 1) * effectiveMultiplier;

  const [paymentMethod, setPaymentMethod] = useState<"crypto" | "wallet">(
    walletBalanceCents !== null && walletBalanceCents >= initialTotalCents
      ? "wallet"
      : "crypto"
  );
  const [selectedMethodId, setSelectedMethodId] = useState<string>(
    paymentMethods[0]?.id ?? ""
  );
  const selectedCryptoMethod =
    paymentMethods.find((m) => m.id === selectedMethodId) ??
    paymentMethods[0] ??
    null;
  const noCryptoAvailable =
    paymentMethod === "crypto" && paymentMethods.length === 0;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasFiniteStock = availableStock !== null;
  const maxQty = fixedQuantity
    ? hasFiniteStock
      ? Math.min(fixedQuantity, Math.max(0, availableStock))
      : fixedQuantity
    : hasFiniteStock
      ? Math.max(0, Math.min(10, availableStock))
      : 10;
  const outOfStock = hasFiniteStock && availableStock <= 0;
  const effectiveQty = fixedQuantity ?? quantity;
  const totalCents = unitPriceCents * effectiveQty * effectiveMultiplier;
  const hasWallet = walletBalanceCents !== null;
  const walletShortfallCents = hasWallet
    ? Math.max(0, totalCents - walletBalanceCents)
    : 0;
  const walletInsufficient =
    paymentMethod === "wallet" && walletShortfallCents > 0;

  const syncQuantity = (nextQty: number) => {
    const clamped = fixedQuantity ?? Math.min(Math.max(1, maxQty), Math.max(1, nextQty));
    setQuantity(clamped);
    if (needsUpgradeAccounts) {
      setUpgradeAccounts((prev) => {
        const next = prev.slice(0, clamped);
        while (next.length < clamped) next.push("");
        return next;
      });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError(t("errorMissingEmail"));
      return;
    }

    const supplierInputs: OrderSupplierInputs = {};
    if (needsTargetEmail) {
      const target = targetEmail.trim();
      if (!target || !target.includes("@")) {
        setError(t("errorMissingTargetEmail"));
        return;
      }
      supplierInputs.customerEmail = target;
    }

    if (needsSlotMonths) {
      supplierInputs.slotMonths = slotMonths;
    }

    if (needsUpgradeAccounts) {
      const cleaned = upgradeAccounts
        .slice(0, effectiveQty)
        .map((a) => a.trim())
        .filter(Boolean);
      if (cleaned.length !== effectiveQty) {
        setError(t("errorMissingUpgradeAccounts", { count: effectiveQty }));
        return;
      }
      const unique = new Set(cleaned.map((a) => a.toLowerCase()));
      if (unique.size !== cleaned.length) {
        setError(t("errorDuplicateUpgradeAccounts"));
        return;
      }
      supplierInputs.customerAccounts = cleaned;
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
          quantity: effectiveQty,
          paymentMethod,
          ...(paymentMethod === "crypto" && selectedCryptoMethod
            ? {
                paymentMethodId: selectedCryptoMethod.id,
                network: selectedCryptoMethod.network,
              }
            : {}),
          customerEmail: trimmedEmail,
          ...(Object.keys(supplierInputs).length > 0 ? { supplierInputs } : {}),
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
          onChange={(e) => {
            const nextVal = e.target.value;
            setEmail(nextVal);
            if (needsTargetEmail && !targetEmailDirty) {
              setTargetEmail(nextVal);
            }
          }}
          placeholder={t("emailPlaceholder")}
          className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
        />
        <p className="text-xs text-[var(--ink-muted)]">{t("emailHelp")}</p>
      </div>

      {needsTargetEmail && (
        <div className="space-y-1.5">
          <label
            htmlFor="checkout-target-email"
            className="block text-sm font-semibold text-[var(--ink)]"
          >
            {t("targetEmailLabel")}
          </label>
          <input
            id="checkout-target-email"
            type="email"
            required
            value={targetEmail}
            onChange={(e) => {
              setTargetEmailDirty(true);
              setTargetEmail(e.target.value);
            }}
            placeholder={t("emailPlaceholder")}
            className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
          />
          <p className="text-xs text-[var(--ink-muted)]">
            {t("targetEmailHelp")}
          </p>
        </div>
      )}

      {needsSlotMonths && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-[var(--ink)]">
            {t("slotMonthsLabel")}
          </legend>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {allowedMonths.map((months) => {
              const selected = slotMonths === months;
              return (
                <button
                  key={months}
                  type="button"
                  onClick={() => setSlotMonths(months)}
                  className={`min-h-11 px-3 rounded-lg border text-sm font-semibold cursor-pointer transition-colors ${
                    selected
                      ? "border-[#7C3AED] bg-[#7C3AED]/10 text-[var(--ink)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[#8B5CF6]"
                  }`}
                >
                  {t("slotMonthOption", { months })}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {fixedQuantity !== undefined ? (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs font-medium text-[var(--ink-muted)]">
          {t("quantityFixedHint", { count: fixedQuantity })}
        </div>
      ) : (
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
              onClick={() => syncQuantity(quantity - 1)}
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
                  syncQuantity(val);
                }
              }}
              className="w-20 min-h-11 text-center rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-semibold tabular-nums text-[var(--ink)]"
            />
            <button
              type="button"
              disabled={outOfStock || quantity >= maxQty}
              onClick={() => syncQuantity(quantity + 1)}
              aria-label="Increase quantity"
              className="min-h-11 min-w-11 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-bold text-[var(--ink)] disabled:opacity-40 cursor-pointer"
            >
              +
            </button>
          </div>
        </div>
      )}

      {needsUpgradeAccounts && (
        <div className="space-y-2.5">
          <div className="text-sm font-semibold text-[var(--ink)]">
            {t("upgradeAccountsLabel", { count: effectiveQty })}
          </div>
          <div className="space-y-2">
            {Array.from({ length: effectiveQty }, (_, idx) => (
              <div key={idx} className="space-y-1">
                <label
                  htmlFor={`upgrade-account-${idx}`}
                  className="block text-xs font-medium text-[var(--ink-muted)]"
                >
                  {t("upgradeAccountItemLabel", { index: idx + 1 })}
                </label>
                <input
                  id={`upgrade-account-${idx}`}
                  type="text"
                  required
                  maxLength={500}
                  value={upgradeAccounts[idx] ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    setUpgradeAccounts((prev) => {
                      const next = [...prev];
                      while (next.length < effectiveQty) next.push("");
                      next[idx] = val;
                      return next;
                    });
                  }}
                  placeholder={t("upgradeAccountPlaceholder")}
                  className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                />
              </div>
            ))}
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            {t("upgradeAccountsHelp", { count: effectiveQty })}
          </p>
        </div>
      )}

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
          {paymentMethods.length === 0 ? (
            <div className="rounded-lg border border-[var(--border)] bg-[var(--warning-bg)] text-[var(--warning-ink)] px-3.5 py-3 text-xs sm:text-sm">
              {t("noCryptoMethods")}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {paymentMethods.map((opt) => {
                const selected = selectedCryptoMethod?.id === opt.id;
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
        disabled={submitting || outOfStock || walletInsufficient || noCryptoAvailable}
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
