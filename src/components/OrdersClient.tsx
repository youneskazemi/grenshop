"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle, MagnifyingGlass } from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { formatPriceUsdt } from "@/lib/format";
import { formatMethodBadge } from "@/lib/payments/presets";
import { TelegramLoginButton } from "./TelegramLoginButton";

export interface OrderListItem {
  id: string;
  orderNumber: string;
  customerEmail: string;
  quantity: number;
  totalPriceCents: number;
  currency?: string;
  network: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  deliveredPayload: string | null;
  createdAt: string;
  product: {
    slug: string;
    titleEn: string;
    titlePt: string;
    denomination: string;
    region: string;
    fulfillmentMode: string;
  };
}

export interface LinkedAccountsState {
  hasGoogle: boolean;
  googleEmail: string | null;
  telegramId: string | null;
  telegramUsername: string | null;
}

export function OrdersClient({
  initialOrders,
  signedIn,
  locale,
  linkedAccounts,
  googleEnabled,
  telegramBotId,
}: {
  initialOrders: OrderListItem[];
  signedIn: boolean;
  locale: string;
  linkedAccounts: LinkedAccountsState | null;
  googleEnabled: boolean;
  telegramBotId: string;
}) {
  const t = useTranslations("orders");
  const tCheckout = useTranslations("checkout");
  const tAuth = useTranslations("auth");
  const router = useRouter();
  const isPt = locale === "pt-BR";

  const [orderNumber, setOrderNumber] = useState("");
  const [email, setEmail] = useState("");
  const [lookupResult, setLookupResult] = useState<OrderListItem[] | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);

  const handleLinkGoogle = async () => {
    setLinkError(null);
    setLinkBusy(true);
    try {
      const res = await authClient.linkSocial({
        provider: "google",
        callbackURL: "/orders",
      });
      if (res?.error) {
        setLinkError(res.error.message || tAuth("googleFailed"));
        setLinkBusy(false);
      }
    } catch {
      setLinkError(tAuth("googleFailed"));
      setLinkBusy(false);
    }
  };

  const handleUnlinkTelegram = async () => {
    setLinkError(null);
    setLinkBusy(true);
    try {
      const res = await fetch("/api/auth/telegram/unlink", {
        method: "POST",
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setLinkError(err.message || "Could not unlink Telegram");
      } else {
        router.refresh();
      }
    } catch {
      setLinkError("Could not unlink Telegram");
    } finally {
      setLinkBusy(false);
    }
  };

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupResult(null);

    if (!orderNumber.trim() || !email.trim()) {
      setLookupError(t("noMatch"));
      return;
    }

    setSearching(true);
    try {
      const res = await fetch(
        `/api/orders/lookup?orderNumber=${encodeURIComponent(orderNumber.trim())}&email=${encodeURIComponent(email.trim())}`
      );
      const data = (await res.json()) as {
        orders?: OrderListItem[];
        error?: string;
      };

      if (!res.ok || !data.orders || data.orders.length === 0) {
        setLookupError(data.error || t("noMatch"));
      } else {
        setLookupResult(data.orders);
      }
    } catch {
      setLookupError(t("noMatch"));
    } finally {
      setSearching(false);
    }
  };

  const renderOrderCard = (item: OrderListItem) => {
    const title = isPt ? item.product.titlePt : item.product.titleEn;
    return (
      <article
        key={item.id}
        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-[var(--ink)]">{title}</h3>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              <span className="font-mono-code font-semibold">{item.orderNumber}</span>
              {" · "}
              {formatMethodBadge(item.currency ?? "USDT", item.network)}
              {" · x"}
              {item.quantity}
            </p>
          </div>
          <div className="text-base font-bold text-[var(--ink)] tabular-nums">
            {formatPriceUsdt(item.totalPriceCents)}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-2 border-t border-[var(--border)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-[var(--surface-subtle)] text-[var(--ink)] font-semibold">
              {tCheckout(`states.${item.paymentStatus}`)}
            </span>
            <span
              className={`px-2.5 py-1 rounded-md font-semibold inline-flex items-center gap-1 ${
                item.fulfillmentStatus === "fulfilled"
                  ? "bg-[var(--mint-bg)] text-[var(--mint-ink)]"
                  : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
              }`}
            >
              {item.fulfillmentStatus === "fulfilled" && (
                <CheckCircle size={14} weight="duotone" aria-hidden="true" />
              )}
              <span>{tCheckout(`states.${item.fulfillmentStatus}`)}</span>
            </span>
          </div>

          <Link
            href={`/checkout/${item.id}?email=${encodeURIComponent(item.customerEmail)}`}
            className="min-h-10 px-3.5 inline-flex items-center rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white font-semibold"
          >
            {t("openCheckout")}
          </Link>
        </div>

        {item.deliveredPayload && (
          <pre className="p-3 rounded-lg bg-[#111827] text-[#5EEAD4] font-mono-code text-xs overflow-x-auto whitespace-pre-wrap break-all">
            {item.deliveredPayload}
          </pre>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-10">
      {signedIn && linkedAccounts && (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[var(--ink)]">
              {t("connectedTitle")}
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {t("connectedSubtitle")}
            </p>
          </div>

          {linkError && (
            <div
              role="alert"
              className="rounded-lg bg-[var(--danger-bg)] text-[var(--danger)] px-3.5 py-2 text-xs font-medium"
            >
              {linkError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--ink)]">Google</div>
                <div className="text-xs text-[var(--ink-muted)] truncate mt-0.5">
                  {linkedAccounts.hasGoogle
                    ? linkedAccounts.googleEmail || t("linkedStatus")
                    : t("notLinkedStatus")}
                </div>
              </div>
              {!linkedAccounts.hasGoogle && googleEnabled && (
                <button
                  type="button"
                  disabled={linkBusy}
                  onClick={handleLinkGoogle}
                  className="min-h-10 px-3.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  {t("linkGoogle")}
                </button>
              )}
            </div>

            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--ink)]">Telegram</div>
                <div className="text-xs text-[var(--ink-muted)] truncate mt-0.5">
                  {linkedAccounts.telegramId
                    ? linkedAccounts.telegramUsername
                      ? `@${linkedAccounts.telegramUsername}`
                      : `ID ${linkedAccounts.telegramId}`
                    : t("notLinkedStatus")}
                </div>
              </div>
              {linkedAccounts.telegramId ? (
                linkedAccounts.hasGoogle ? (
                  <button
                    type="button"
                    disabled={linkBusy}
                    onClick={handleUnlinkTelegram}
                    className="min-h-10 px-3.5 rounded-lg border border-[var(--border)] hover:border-[#8B5CF6] text-xs font-semibold text-[var(--ink)] shrink-0 cursor-pointer"
                  >
                    {t("unlinkTelegram")}
                  </button>
                ) : (
                  <p className="text-xs text-[var(--ink-muted)] max-w-[210px]">
                    {t("telegramUnlinkHint")}
                  </p>
                )
              ) : (
                <TelegramLoginButton
                  botId={telegramBotId}
                  variant="compact"
                  label={t("linkTelegram")}
                  onSuccess={() => router.refresh()}
                />
              )}
            </div>
          </div>
        </section>
      )}

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <h2 className="text-lg font-bold text-[var(--ink)]">
          {t("lookupTitle")}
        </h2>
        <form
          onSubmit={handleLookup}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          noValidate
        >
          <div className="md:col-span-4 space-y-1">
            <label
              htmlFor="lookup-order-number"
              className="block text-xs font-semibold text-[var(--ink)]"
            >
              {t("orderNumberLabel")}
            </label>
            <input
              id="lookup-order-number"
              type="text"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder={t("orderNumberPlaceholder")}
              className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
            />
          </div>

          <div className="md:col-span-5 space-y-1">
            <label
              htmlFor="lookup-email"
              className="block text-xs font-semibold text-[var(--ink)]"
            >
              {t("emailLabel")}
            </label>
            <input
              id="lookup-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("emailPlaceholder")}
              className="w-full min-h-11 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={searching}
              className="w-full min-h-11 px-4 inline-flex items-center justify-center gap-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              <MagnifyingGlass size={16} weight="bold" aria-hidden="true" />
              <span>{searching ? t("lookupSearching") : t("lookupButton")}</span>
            </button>
          </div>
        </form>

        {lookupError && (
          <div
            role="alert"
            className="rounded-lg bg-[var(--danger-bg)] text-[var(--danger)] px-3.5 py-2.5 text-sm font-medium"
          >
            {lookupError}
          </div>
        )}

        {lookupResult && (
          <div className="space-y-3 pt-2">
            {lookupResult.map(renderOrderCard)}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[var(--ink)]">
          {t("historyTitle")}
        </h2>

        {!signedIn ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-[var(--ink-muted)]">
              {t("emptySignedOut")}
            </p>
            <Link
              href="/auth"
              className="min-h-11 px-4 inline-flex items-center justify-center rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-semibold shrink-0"
            >
              {t("signInAction")}
            </Link>
          </div>
        ) : initialOrders.length === 0 ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-[var(--ink-muted)]">
              {t("emptySignedIn")}
            </p>
            <Link
              href="/"
              className="min-h-11 px-4 inline-flex items-center justify-center rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-semibold shrink-0"
            >
              {t("goToCatalog")}
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {initialOrders.map(renderOrderCard)}
          </div>
        )}
      </section>
    </div>
  );
}
