"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  ArrowsClockwise,
  Check,
  CheckCircle,
  Clock,
  Copy,
  GlobeHemisphereWest,
  Headset,
  Key,
  Lightning,
  MagnifyingGlass,
  Package,
  QrCode,
  ShoppingBag,
  Sparkle,
  Wallet,
} from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { BrandLogo } from "@/components/BrandLogo";
import { BrandMark } from "@/components/BrandMark";
import { NetworkIcon } from "@/components/NetworkIcon";
import { ProductArtwork } from "@/components/ProductArtwork";
import { useTheme } from "@/components/ThemeProvider";
import { usePathname, useRouter } from "@/i18n/navigation";
import type { ProductWithStock } from "@/lib/catalog";
import { formatPriceUsdt } from "@/lib/format";
import {
  formatMethodBadge,
  formatNetworkDisplay,
  type PaymentMethodDTO,
} from "@/lib/payments/presets";
import {
  classifyProduct,
  cleanProductTitle,
  COLLECTION_ORDER,
  parseProductDescription,
  type StorefrontCollectionId,
} from "@/lib/product-catalog-meta";
import {
  getPublicTelegramBotHandle,
  getPublicTelegramSupportHandle,
  getPublicTelegramSupportUrl,
} from "@/lib/public-links";
import { validateOrderSupplierInputs } from "@/lib/suppliers/canboso";
import {
  getTelegramWebApp,
  tmaHaptic,
  tmaOpenExternal,
  tmaReadyAndExpand,
  tmaSyncTheme,
} from "@/lib/telegram/webapp-sdk";

interface MiniAppUser {
  id: string;
  name: string;
  email: string;
  role: string;
  telegramId?: string | null;
  telegramUsername?: string | null;
  walletBalanceCents: number;
}

interface MiniAppOrderDTO {
  id: string;
  orderNumber: string;
  productId: string;
  productSlug: string;
  productTitleEn: string;
  productTitlePt: string;
  fulfillmentMode: string;
  quantity: number;
  totalPriceCents: number;
  currency: string;
  network: string;
  paymentProvider: string;
  payAddress: string;
  payAmount: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  deliveredPayload: string | null;
  supplierOrderStatus: string | null;
  expiresAt: string;
  createdAt: string;
}

interface MiniAppWalletTx {
  id: string;
  type: string;
  amountCents: number;
  balanceAfterCents: number;
  note: string | null;
  createdAt: string;
}

interface ActiveInvoiceState {
  id: string;
  orderNumber: string;
  productTitle: string;
  totalPriceCents: number;
  currency: string;
  network: string;
  payAddress: string;
  payAmount: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  deliveredPayload: string | null;
  expiresAt: string;
  customerEmail: string;
  qrSvg: string | null;
}

interface ActiveTopupState {
  id: string;
  referenceNumber: string;
  amountCents: number;
  currency: string;
  network: string;
  payAddress: string;
  payAmount: string;
  status: string;
  expiresAt: string;
  qrSvg: string | null;
}

interface TelegramMiniAppProps {
  locale: string;
  initialProducts: ProductWithStock[];
  initialPaymentMethods: PaymentMethodDTO[];
  initialUser: MiniAppUser | null;
  isSandbox: boolean;
  startParamFromUrl?: string;
}

const BEARER_STORAGE_KEY = "grenshop_tma_bearer";

export function TelegramMiniApp({
  locale,
  initialProducts,
  initialPaymentMethods,
  initialUser,
  isSandbox,
  startParamFromUrl,
}: TelegramMiniAppProps) {
  const t = useTranslations("tma");
  const tCol = useTranslations("collections");
  const tWallet = useTranslations("wallet");
  const { theme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const isPt = locale === "pt-BR";

  const [tab, setTab] = useState<"shop" | "wallet" | "orders">("shop");
  const [user, setUser] = useState<MiniAppUser | null>(initialUser);
  const [bearerToken, setBearerToken] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return window.sessionStorage.getItem(BEARER_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [isInsideTelegram, setIsInsideTelegram] = useState(false);
  const [authStatus, setAuthStatus] = useState<
    "checking" | "authenticated" | "guest"
  >(initialUser ? "authenticated" : "checking");

  // Shop filters & active detail/invoice
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCollection, setActiveCollection] = useState<
    "all" | StorefrontCollectionId
  >("all");
  const [selectedProduct, setSelectedProduct] =
    useState<ProductWithStock | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<ActiveInvoiceState | null>(
    null
  );

  // Checkout form state
  const [qty, setQty] = useState(1);
  const [selectedMethodId, setSelectedMethodId] = useState(
    initialPaymentMethods[0]?.id ?? ""
  );
  const [customerEmail, setCustomerEmail] = useState(initialUser?.email ?? "");
  const [targetAccountEmail, setTargetAccountEmail] = useState("");
  const [slotMonths, setSlotMonths] = useState<number>(1);
  const [customerAccountsText, setCustomerAccountsText] = useState("");
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Wallet state
  const [walletTxs, setWalletTxs] = useState<MiniAppWalletTx[]>([]);
  const [topupAmountUsd, setTopupAmountUsd] = useState("10");
  const [topupMethodId, setTopupMethodId] = useState(
    initialPaymentMethods[0]?.id ?? ""
  );
  const [topupBusy, setTopupBusy] = useState(false);
  const [topupError, setTopupError] = useState<string | null>(null);
  const [activeTopup, setActiveTopup] = useState<ActiveTopupState | null>(null);

  // Orders state
  const [myOrders, setMyOrders] = useState<MiniAppOrderDTO[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  // UI feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const deepLinkAppliedRef = useRef(false);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {};
    if (bearerToken) {
      h.Authorization = `Bearer ${bearerToken}`;
    }
    return h;
  }, [bearerToken]);

  const applyStartParam = useCallback(
    (param: string | null | undefined) => {
      if (!param || deepLinkAppliedRef.current) return;
      deepLinkAppliedRef.current = true;
      if (param === "wallet") {
        setTab("wallet");
        return;
      }
      if (param === "orders") {
        setTab("orders");
        return;
      }
      let target: ProductWithStock | undefined;
      if (param.startsWith("p_")) {
        const pid = param.slice(2);
        target = initialProducts.find((p) => p.id === pid);
      } else if (param.startsWith("s_")) {
        const slug = param.slice(2);
        target = initialProducts.find((p) => p.slug === slug);
      }
      if (target) {
        setTab("shop");
        setSelectedProduct(target);
      }
    },
    [initialProducts]
  );

  const refreshWallet = useCallback(
    async (overrideToken?: string) => {
      const headers: Record<string, string> = {};
      const tok = overrideToken ?? bearerToken;
      if (tok) headers.Authorization = `Bearer ${tok}`;
      const res = await fetch("/api/wallet", { headers, cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        balanceCents?: number;
        transactions?: MiniAppWalletTx[];
      };
      if (typeof data.balanceCents === "number") {
        setUser((prev) =>
          prev ? { ...prev, walletBalanceCents: data.balanceCents! } : prev
        );
      }
      if (Array.isArray(data.transactions)) {
        setWalletTxs(data.transactions);
      }
    },
    [bearerToken]
  );

  const refreshOrders = useCallback(
    async (syncOpen = false, overrideToken?: string) => {
      setOrdersLoading(true);
      try {
        const headers: Record<string, string> = {};
        const tok = overrideToken ?? bearerToken;
        if (tok) headers.Authorization = `Bearer ${tok}`;
        const res = await fetch(
          `/api/orders/mine${syncOpen ? "?sync=1" : ""}`,
          { headers, cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { orders?: MiniAppOrderDTO[] };
        if (Array.isArray(data.orders)) {
          setMyOrders(data.orders);
        }
      } finally {
        setOrdersLoading(false);
      }
    },
    [bearerToken]
  );

  // Initialize Telegram WebApp SDK + perform HMAC initData auto sign-in
  useEffect(() => {
    let cancelled = false;
    let attempts = 0;

    const tryInit = async () => {
      const tg = getTelegramWebApp();
      if (!tg) {
        attempts += 1;
        if (attempts < 15 && !cancelled) {
          setTimeout(tryInit, 150);
          return;
        }
        setAuthStatus(initialUser ? "authenticated" : "guest");
        applyStartParam(startParamFromUrl);
        if (initialUser) {
          void refreshWallet();
          void refreshOrders();
        }
        return;
      }

      setIsInsideTelegram(true);
      tmaReadyAndExpand();
      tmaSyncTheme(theme === "dark");

      const initData = tg.initData?.trim() ?? "";
      const sdkStartParam =
        tg.initDataUnsafe?.start_param?.trim() || startParamFromUrl;
      applyStartParam(sdkStartParam);

      if (!initData) {
        setAuthStatus(initialUser ? "authenticated" : "guest");
        if (initialUser) {
          void refreshWallet();
          void refreshOrders();
        }
        return;
      }

      try {
        const res = await fetch("/api/auth/telegram/webapp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ initData }),
        });
        if (!res.ok) {
          if (!cancelled) {
            setAuthStatus(initialUser ? "authenticated" : "guest");
          }
          return;
        }

        const data = (await res.json()) as {
          ok: boolean;
          token?: string;
          startParam?: string | null;
          user?: MiniAppUser;
        };

        if (cancelled) return;
        if (data.token) {
          setBearerToken(data.token);
          try {
            window.sessionStorage.setItem(BEARER_STORAGE_KEY, data.token);
          } catch {
            // Ignore storage restriction
          }
        }
        if (data.user) {
          setUser(data.user);
          setCustomerEmail((prev) => prev || data.user!.email || "");
        }
        setAuthStatus("authenticated");
        applyStartParam(data.startParam ?? sdkStartParam);
        await Promise.all([
          refreshWallet(data.token),
          refreshOrders(false, data.token),
        ]);
      } catch {
        if (!cancelled) {
          setAuthStatus(initialUser ? "authenticated" : "guest");
        }
      }
    };

    void tryInit();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync Telegram WebApp chrome color with theme
  useEffect(() => {
    if (isInsideTelegram) {
      tmaSyncTheme(theme === "dark");
    }
  }, [isInsideTelegram, theme]);

  // Native Telegram BackButton integration
  useEffect(() => {
    const tg = getTelegramWebApp();
    const backBtn = tg?.BackButton;
    if (!backBtn) return;

    const shouldShow = Boolean(activeInvoice || selectedProduct);
    if (shouldShow) {
      backBtn.show();
    } else {
      backBtn.hide();
    }

    const handleBack = () => {
      tmaHaptic("tap");
      if (activeInvoice) {
        setActiveInvoice(null);
      } else if (selectedProduct) {
        setSelectedProduct(null);
        setCheckoutError(null);
      }
    };

    backBtn.onClick(handleBack);
    return () => {
      backBtn.offClick(handleBack);
    };
  }, [activeInvoice, selectedProduct]);

  // Reset checkout fields when selecting a different product
  useEffect(() => {
    if (!selectedProduct) return;
    setQty(selectedProduct.purchaseRequirements?.quantityFixed ?? 1);
    setSlotMonths(
      selectedProduct.purchaseRequirements?.allowedMonths?.[0] ?? 1
    );
    setTargetAccountEmail("");
    setCustomerAccountsText("");
    setCheckoutError(null);
  }, [selectedProduct]);

  // Poll active crypto invoice every 5s while waiting payment/fulfillment
  useEffect(() => {
    if (!activeInvoice) return;
    const settled =
      activeInvoice.fulfillmentStatus === "fulfilled" ||
      activeInvoice.paymentStatus === "expired" ||
      activeInvoice.paymentStatus === "failed";
    if (settled) return;

    const timer = setInterval(async () => {
      const res = await fetch(
        `/api/orders/${activeInvoice.id}?email=${encodeURIComponent(activeInvoice.customerEmail)}`,
        { headers: authHeaders(), cache: "no-store" }
      );
      if (!res.ok) return;
      const json = (await res.json()) as {
        order?: {
          paymentStatus: string;
          fulfillmentStatus: string;
          deliveredPayload: string | null;
        };
      };
      if (!json.order) return;
      setActiveInvoice((prev) =>
        prev
          ? {
              ...prev,
              paymentStatus: json.order!.paymentStatus,
              fulfillmentStatus: json.order!.fulfillmentStatus,
              deliveredPayload: json.order!.deliveredPayload,
            }
          : prev
      );
      if (json.order.fulfillmentStatus === "fulfilled") {
        tmaHaptic("success");
        void refreshOrders();
      }
    }, 5000);

    return () => clearInterval(timer);
  }, [activeInvoice, authHeaders, refreshOrders]);

  // Poll active top-up every 5s until credited
  useEffect(() => {
    if (!activeTopup || activeTopup.status === "confirmed") return;
    const timer = setInterval(async () => {
      const prevBal = user?.walletBalanceCents ?? 0;
      const res = await fetch("/api/wallet", {
        headers: authHeaders(),
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        balanceCents?: number;
        topups?: Array<{ id: string; status: string }>;
        transactions?: MiniAppWalletTx[];
      };
      const updated = json.topups?.find((tu) => tu.id === activeTopup.id);
      if (updated) {
        setActiveTopup((prev) =>
          prev ? { ...prev, status: updated.status } : prev
        );
      }
      if (
        typeof json.balanceCents === "number" &&
        json.balanceCents !== prevBal
      ) {
        tmaHaptic("success");
        setUser((prev) =>
          prev ? { ...prev, walletBalanceCents: json.balanceCents! } : prev
        );
      }
      if (Array.isArray(json.transactions)) {
        setWalletTxs(json.transactions);
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [activeTopup, authHeaders, user?.walletBalanceCents]);

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    tmaHaptic("select");
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialProducts.filter((p) => {
      if (
        activeCollection !== "all" &&
        classifyProduct(p).collection !== activeCollection
      ) {
        return false;
      }
      if (!q) return true;
      const meta = classifyProduct(p);
      return (
        p.titleEn.toLowerCase().includes(q) ||
        p.titlePt.toLowerCase().includes(q) ||
        meta.brandLabel.toLowerCase().includes(q) ||
        p.summaryEn.toLowerCase().includes(q)
      );
    });
  }, [activeCollection, initialProducts, searchQuery]);

  const selectedProductSiblings = useMemo(() => {
    if (!selectedProduct) return [];
    const targetBrand = classifyProduct(selectedProduct).brandId;
    return initialProducts.filter(
      (p) => classifyProduct(p).brandId === targetBrand
    );
  }, [initialProducts, selectedProduct]);

  const selectedProductSupplierInputs = useMemo(() => {
    const accounts = customerAccountsText
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      ...(targetAccountEmail.trim()
        ? { customerEmail: targetAccountEmail.trim() }
        : {}),
      ...(selectedProduct?.supplierProductId === "slot_chatgpt_business"
        ? { slotMonths }
        : {}),
      ...(accounts.length > 0 ? { customerAccounts: accounts } : {}),
    };
  }, [
    customerAccountsText,
    selectedProduct?.supplierProductId,
    slotMonths,
    targetAccountEmail,
  ]);

  const checkoutTotalCents = useMemo(() => {
    if (!selectedProduct) return 0;
    const v = validateOrderSupplierInputs(
      selectedProduct,
      qty,
      selectedProductSupplierInputs,
      customerEmail
    );
    const mult = v.ok ? v.priceMultiplier : 1;
    return selectedProduct.priceCents * qty * mult;
  }, [customerEmail, qty, selectedProduct, selectedProductSupplierInputs]);

  const handleCheckout = async (method: "wallet" | "crypto") => {
    if (!selectedProduct) return;
    setCheckoutError(null);

    const emailToUse = (
      customerEmail.trim() ||
      user?.email ||
      ""
    ).toLowerCase();
    if (!emailToUse || !emailToUse.includes("@")) {
      setCheckoutError(t("errInvalidEmail"));
      tmaHaptic("error");
      return;
    }

    const validation = validateOrderSupplierInputs(
      selectedProduct,
      qty,
      selectedProductSupplierInputs,
      emailToUse
    );
    if (!validation.ok) {
      setCheckoutError(validation.error);
      tmaHaptic("error");
      return;
    }

    if (method === "crypto" && !selectedMethodId) {
      setCheckoutError(t("errNoNetwork"));
      return;
    }

    setCheckoutBusy(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify({
          productId: selectedProduct.id,
          quantity: qty,
          paymentMethod: method,
          ...(method === "crypto" ? { paymentMethodId: selectedMethodId } : {}),
          customerEmail: emailToUse,
          supplierInputs: selectedProductSupplierInputs,
        }),
      });

      const json = (await res.json()) as {
        error?: string;
        balanceAfterCents?: number;
        qrSvg?: string;
        order?: {
          id: string;
          orderNumber: string;
          totalPriceCents: number;
          currency: string;
          network: string;
          payAddress: string;
          payAmount: string;
          paymentStatus: string;
          fulfillmentStatus: string;
          deliveredPayload: string | null;
          expiresAt: string;
        };
      };

      if (!res.ok || !json.order) {
        setCheckoutError(json.error || t("errOrderFailed"));
        tmaHaptic("error");
        return;
      }

      tmaHaptic("success");
      if (typeof json.balanceAfterCents === "number") {
        setUser((prev) =>
          prev ? { ...prev, walletBalanceCents: json.balanceAfterCents! } : prev
        );
      }

      setActiveInvoice({
        id: json.order.id,
        orderNumber: json.order.orderNumber,
        productTitle: cleanProductTitle(
          isPt ? selectedProduct.titlePt : selectedProduct.titleEn
        ),
        totalPriceCents: json.order.totalPriceCents,
        currency: json.order.currency,
        network: json.order.network,
        payAddress: json.order.payAddress,
        payAmount: json.order.payAmount,
        paymentStatus: json.order.paymentStatus,
        fulfillmentStatus: json.order.fulfillmentStatus,
        deliveredPayload: json.order.deliveredPayload,
        expiresAt: json.order.expiresAt,
        customerEmail: emailToUse,
        qrSvg: json.qrSvg ?? null,
      });

      if (user) {
        void refreshOrders();
        void refreshWallet();
      }
    } catch {
      setCheckoutError(t("errOrderFailed"));
      tmaHaptic("error");
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleSandboxSimulateOrder = async (invoice: ActiveInvoiceState) => {
    setCheckoutBusy(true);
    try {
      const res = await fetch("/api/webhooks/sandbox/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: invoice.id,
          outcome: "confirmed",
        }),
      });
      if (res.ok) {
        const poll = await fetch(
          `/api/orders/${invoice.id}?email=${encodeURIComponent(invoice.customerEmail)}`,
          { headers: authHeaders(), cache: "no-store" }
        );
        if (poll.ok) {
          const data = (await poll.json()) as {
            order?: {
              paymentStatus: string;
              fulfillmentStatus: string;
              deliveredPayload: string | null;
            };
          };
          if (data.order) {
            setActiveInvoice((prev) =>
              prev
                ? {
                    ...prev,
                    paymentStatus: data.order!.paymentStatus,
                    fulfillmentStatus: data.order!.fulfillmentStatus,
                    deliveredPayload: data.order!.deliveredPayload,
                  }
                : prev
            );
            tmaHaptic("success");
            if (user) void refreshOrders();
          }
        }
      }
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleCreateTopup = async (e: FormEvent) => {
    e.preventDefault();
    setTopupError(null);
    const amountUsd = Number(topupAmountUsd);
    if (!Number.isFinite(amountUsd) || amountUsd < 1 || amountUsd > 10_000) {
      setTopupError(t("errInvalidTopup"));
      return;
    }

    setTopupBusy(true);
    try {
      const res = await fetch("/api/wallet/topups", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify({
          amountUsd,
          paymentMethodId: topupMethodId,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        qrSvg?: string;
        topup?: ActiveTopupState;
      };
      if (!res.ok || !json.topup) {
        setTopupError(json.error || t("errTopupFailed"));
        tmaHaptic("error");
        return;
      }
      tmaHaptic("success");
      setActiveTopup({ ...json.topup, qrSvg: json.qrSvg ?? null });
    } catch {
      setTopupError(t("errTopupFailed"));
    } finally {
      setTopupBusy(false);
    }
  };

  const handleSandboxSimulateTopup = async (topupId: string) => {
    setTopupBusy(true);
    try {
      await fetch("/api/webhooks/sandbox/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topupId, outcome: "confirmed" }),
      });
      await refreshWallet();
      setActiveTopup((prev) =>
        prev && prev.id === topupId ? { ...prev, status: "confirmed" } : prev
      );
      tmaHaptic("success");
    } finally {
      setTopupBusy(false);
    }
  };

  const botHandle = getPublicTelegramBotHandle();
  const supportHandle = getPublicTelegramSupportHandle();

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col">
      {/* Sticky Mini App Header */}
      <header className="sticky top-0 z-30 bg-[var(--midnight)] text-white border-b border-white/10">
        <div className="max-w-2xl mx-auto px-3.5 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              tmaHaptic("tap");
              setActiveInvoice(null);
              setSelectedProduct(null);
              setTab("shop");
            }}
            className="flex items-center gap-2 text-left cursor-pointer"
          >
            <BrandLogo variant="dark-bg" size="sm" />
          </button>

          <div className="flex items-center gap-1.5">
            {user && (
              <button
                type="button"
                onClick={() => {
                  tmaHaptic("tap");
                  setActiveInvoice(null);
                  setSelectedProduct(null);
                  setTab("wallet");
                }}
                className="min-h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-mono-code font-bold tabular-nums text-white cursor-pointer"
              >
                <Wallet
                  size={14}
                  weight="duotone"
                  className="text-[var(--mint)]"
                  aria-hidden="true"
                />
                <span>{formatPriceUsdt(user.walletBalanceCents)}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                tmaHaptic("select");
                router.replace(pathname, { locale: isPt ? "en" : "pt-BR" });
              }}
              aria-label="Switch language"
              className="min-h-9 px-2 inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white cursor-pointer"
            >
              <GlobeHemisphereWest size={14} aria-hidden="true" />
              <span>{isPt ? "PT" : "EN"}</span>
            </button>

            <button
              type="button"
              onClick={() => tmaOpenExternal(getPublicTelegramSupportUrl())}
              aria-label={`Support @${supportHandle}`}
              className="min-h-9 px-2 inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/15 text-white cursor-pointer"
            >
              <Headset size={15} weight="duotone" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Scrollable Viewport */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-3.5 pt-4 pb-24 space-y-4">
        {/* Browser Preview Notice when opened outside Telegram WebView */}
        {authStatus === "guest" && !isInsideTelegram && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--ink-muted)]">
              {t("previewBanner", { bot: `@${botHandle}` })}
            </span>
            <button
              type="button"
              onClick={() => tmaOpenExternal(`https://t.me/${botHandle}`)}
              className="font-semibold text-[var(--violet-brand)] hover:underline cursor-pointer"
            >
              @{botHandle}
            </button>
          </div>
        )}

        {/* Active Crypto Invoice / Fulfillment View */}
        {activeInvoice ? (
          <section className="space-y-4">
            <button
              type="button"
              onClick={() => setActiveInvoice(null)}
              className="min-h-10 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              <ArrowLeft size={14} weight="bold" aria-hidden="true" />
              <span>{t("backToProduct")}</span>
            </button>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono-code text-xs text-[var(--ink-muted)]">
                    {activeInvoice.orderNumber}
                  </div>
                  <h1 className="text-base font-bold text-[var(--ink)]">
                    {activeInvoice.productTitle}
                  </h1>
                </div>
                <span
                  className={`px-2.5 py-1 rounded text-xs font-semibold ${
                    activeInvoice.fulfillmentStatus === "fulfilled"
                      ? "bg-[var(--mint-bg)] text-[var(--mint-ink)]"
                      : activeInvoice.paymentStatus === "expired"
                        ? "bg-[var(--danger-bg)] text-[var(--danger)]"
                        : "bg-[var(--warning-bg)] text-[var(--warning-ink)]"
                  }`}
                >
                  {activeInvoice.fulfillmentStatus === "fulfilled"
                    ? t("statusDelivered")
                    : activeInvoice.paymentStatus === "confirming"
                      ? t("statusConfirming")
                      : t("statusAwaitingPay")}
                </span>
              </div>

              {activeInvoice.deliveredPayload ? (
                <div className="rounded-xl border border-[#2DD4BF] bg-[var(--mint-bg)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--mint-ink)]">
                      <Key size={15} weight="duotone" aria-hidden="true" />
                      <span>{t("deliveredVaultTitle")}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText("payload", activeInvoice.deliveredPayload!)
                      }
                      className="min-h-8 px-2.5 inline-flex items-center gap-1 rounded-md bg-[var(--surface)] text-xs font-semibold text-[var(--ink)] cursor-pointer"
                    >
                      {copiedKey === "payload" ? (
                        <Check size={13} weight="bold" aria-hidden="true" />
                      ) : (
                        <Copy size={13} aria-hidden="true" />
                      )}
                      <span>
                        {copiedKey === "payload" ? t("copied") : t("copy")}
                      </span>
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap break-all font-mono-code text-xs text-[var(--ink)] bg-[var(--surface)] rounded-lg border border-[var(--border)] p-3">
                    {activeInvoice.deliveredPayload}
                  </pre>
                </div>
              ) : (
                <>
                  {activeInvoice.qrSvg && (
                    <div className="flex flex-col items-center gap-2 py-2">
                      <div
                        className="p-3 rounded-xl bg-white border border-[var(--border)] w-48 h-48 [&>svg]:w-full [&>svg]:h-full"
                        dangerouslySetInnerHTML={{
                          __html: activeInvoice.qrSvg,
                        }}
                      />
                      <span className="text-[11px] font-mono-code text-[var(--ink-muted)]">
                        {formatNetworkDisplay(activeInvoice.network)}
                      </span>
                    </div>
                  )}

                  <div className="space-y-2.5 text-xs">
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[var(--ink-muted)]">
                          {t("sendExactAmount")}
                        </div>
                        <div className="font-mono-code font-bold text-sm text-[var(--ink)] tabular-nums">
                          {activeInvoice.payAmount} {activeInvoice.currency}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText("payAmt", activeInvoice.payAmount)
                        }
                        className="min-h-9 px-3 inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] font-semibold text-[var(--ink)] cursor-pointer"
                      >
                        {copiedKey === "payAmt" ? (
                          <Check size={13} weight="bold" aria-hidden="true" />
                        ) : (
                          <Copy size={13} aria-hidden="true" />
                        )}
                        <span>
                          {copiedKey === "payAmt" ? t("copied") : t("copy")}
                        </span>
                      </button>
                    </div>

                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--ink-muted)]">
                          {t("depositAddress")}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            copyText("payAddr", activeInvoice.payAddress)
                          }
                          className="inline-flex items-center gap-1 font-semibold text-[var(--violet-brand)] cursor-pointer"
                        >
                          {copiedKey === "payAddr" ? (
                            <Check size={13} weight="bold" aria-hidden="true" />
                          ) : (
                            <Copy size={13} aria-hidden="true" />
                          )}
                          <span>
                            {copiedKey === "payAddr" ? t("copied") : t("copy")}
                          </span>
                        </button>
                      </div>
                      <div className="font-mono-code text-[11px] break-all text-[var(--ink)]">
                        {activeInvoice.payAddress}
                      </div>
                    </div>
                  </div>

                  {isSandbox && activeInvoice.paymentStatus === "pending" && (
                    <button
                      type="button"
                      disabled={checkoutBusy}
                      onClick={() =>
                        void handleSandboxSimulateOrder(activeInvoice)
                      }
                      className="w-full min-h-11 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t("sandboxSimulatePaid")}
                    </button>
                  )}
                </>
              )}
            </div>
          </section>
        ) : tab === "shop" && selectedProduct ? (
          /* Product Detail & Compact Checkout View */
          <section className="space-y-4">
            <button
              type="button"
              onClick={() => {
                tmaHaptic("tap");
                setSelectedProduct(null);
                setCheckoutError(null);
              }}
              className="min-h-10 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              <ArrowLeft size={14} weight="bold" aria-hidden="true" />
              <span>{t("backToCatalog")}</span>
            </button>

            {(() => {
              const p = selectedProduct;
              const meta = classifyProduct(p);
              const title = cleanProductTitle(isPt ? p.titlePt : p.titleEn);
              const parsedDesc = parseProductDescription(
                isPt ? p.descriptionPt : p.descriptionEn,
                meta.collection === "vpn_security"
              );
              const outOfStock =
                p.availableStock !== null && p.availableStock <= 0;
              const canPayWallet =
                Boolean(user) &&
                (user?.walletBalanceCents ?? 0) >= checkoutTotalCents;

              return (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                    <ProductArtwork
                      imageUrl={p.imageUrl}
                      brandId={meta.brandId}
                      brandLabel={meta.brandLabel}
                      collectionLabel={tCol(meta.collection)}
                      title={title}
                      variant="detail"
                    />
                    <div className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                            {meta.brandLabel} · {tCol(meta.collection)}
                          </div>
                          <h1 className="text-lg font-bold text-[var(--ink)] mt-0.5">
                            {title}
                          </h1>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono-code font-bold text-lg text-[var(--ink)] tabular-nums">
                            {formatPriceUsdt(p.priceCents)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        <span
                          className={`px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1 ${
                            p.fulfillmentMode === "instant_code"
                              ? "bg-[var(--mint-bg)] text-[var(--mint-ink)]"
                              : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                          }`}
                        >
                          <Lightning size={12} weight="fill" aria-hidden="true" />
                          <span>
                            {isPt ? p.deliveryEstimatePt : p.deliveryEstimateEn}
                          </span>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[var(--surface-subtle)] font-mono-code font-semibold text-[var(--ink)]">
                          {p.availableStock === null
                            ? t("stockOnDemand")
                            : p.availableStock > 0
                              ? t("stockCount", { count: p.availableStock })
                              : t("stockOut")}
                        </span>
                        {meta.duration && (
                          <span className="px-2 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
                            {meta.duration}
                          </span>
                        )}
                        {(isPt
                          ? meta.warrantyLabelPt
                          : meta.warrantyLabelEn) && (
                          <span className="px-2 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
                            {isPt
                              ? meta.warrantyLabelPt
                              : meta.warrantyLabelEn}
                          </span>
                        )}
                      </div>

                      {parsedDesc.cleanedBody && (
                        <p className="text-xs leading-relaxed text-[var(--ink-muted)] whitespace-pre-line">
                          {parsedDesc.cleanedBody}
                        </p>
                      )}

                      {selectedProductSiblings.length > 1 && (
                        <div className="pt-2 border-t border-[var(--border)] space-y-1.5">
                          <div className="text-[11px] font-semibold text-[var(--ink-muted)]">
                            {t("otherPlans", { brand: meta.brandLabel })}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {selectedProductSiblings.slice(0, 6).map((sib) => (
                              <button
                                key={sib.id}
                                type="button"
                                onClick={() => {
                                  tmaHaptic("select");
                                  setSelectedProduct(sib);
                                }}
                                className={`min-h-8 px-2.5 rounded-md border text-[11px] font-semibold cursor-pointer ${
                                  sib.id === p.id
                                    ? "border-[var(--violet-brand)] bg-[var(--violet-cta)] text-white"
                                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)]"
                                }`}
                              >
                                {cleanProductTitle(
                                  isPt ? sib.titlePt : sib.titleEn
                                )}{" "}
                                · {formatPriceUsdt(sib.priceCents)}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Checkout Form Card */}
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ink)]">
                        {t("quantityLabel")}
                      </span>
                      {p.purchaseRequirements?.quantityFixed ? (
                        <span className="font-mono-code text-xs font-bold text-[var(--ink)]">
                          {p.purchaseRequirements.quantityFixed}
                        </span>
                      ) : (
                        <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--bg)]">
                          <button
                            type="button"
                            onClick={() => setQty((q) => Math.max(1, q - 1))}
                            className="min-h-9 w-9 font-bold text-[var(--ink)] cursor-pointer"
                          >
                            -
                          </button>
                          <span className="px-3 font-mono-code text-xs font-bold tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const maxStock =
                                p.availableStock !== null
                                  ? Math.min(10, p.availableStock)
                                  : 10;
                              setQty((q) => Math.min(Math.max(1, maxStock), q + 1));
                            }}
                            className="min-h-9 w-9 font-bold text-[var(--ink)] cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>

                    {p.purchaseRequirements?.slotMonths &&
                      p.purchaseRequirements.allowedMonths?.length && (
                        <div className="space-y-1.5 text-xs">
                          <label className="block font-semibold text-[var(--ink)]">
                            {t("slotDurationLabel")}
                          </label>
                          <div className="flex flex-wrap gap-2">
                            {p.purchaseRequirements.allowedMonths.map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setSlotMonths(m)}
                                className={`min-h-9 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                                  slotMonths === m
                                    ? "border-[var(--violet-brand)] bg-[var(--violet-cta)] text-white"
                                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)]"
                                }`}
                              >
                                {m} mo
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                    {p.purchaseRequirements?.customerEmail && (
                      <div className="space-y-1 text-xs">
                        <label className="block font-semibold text-[var(--ink)]">
                          {t("targetAccountEmailLabel")}
                        </label>
                        <input
                          type="email"
                          required
                          value={targetAccountEmail}
                          onChange={(e) =>
                            setTargetAccountEmail(e.target.value)
                          }
                          placeholder="account-to-upgrade@gmail.com"
                          className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                        />
                      </div>
                    )}

                    {p.purchaseRequirements?.customerAccounts && (
                      <div className="space-y-1 text-xs">
                        <label className="block font-semibold text-[var(--ink)]">
                          {t("upgradeAccountsLabel", { qty })}
                        </label>
                        <textarea
                          rows={2}
                          value={customerAccountsText}
                          onChange={(e) =>
                            setCustomerAccountsText(e.target.value)
                          }
                          placeholder="user1@domain.com&#10;user2@domain.com"
                          className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-xs text-[var(--ink)]"
                        />
                      </div>
                    )}

                    <div className="space-y-1 text-xs">
                      <label className="block font-semibold text-[var(--ink)]">
                        {t("deliveryEmailLabel")}
                      </label>
                      <input
                        type="email"
                        required
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                      />
                    </div>

                    {/* Enabled Crypto Network Selector */}
                    {initialPaymentMethods.length > 0 && (
                      <div className="space-y-1.5 text-xs">
                        <div className="font-semibold text-[var(--ink)]">
                          {t("cryptoMethodLabel")}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {initialPaymentMethods.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                tmaHaptic("select");
                                setSelectedMethodId(m.id);
                              }}
                              className={`min-h-11 px-2.5 rounded-lg border flex items-center gap-2 text-left text-xs font-semibold cursor-pointer ${
                                selectedMethodId === m.id
                                  ? "border-[var(--violet-brand)] bg-[var(--surface-subtle)] text-[var(--ink)]"
                                  : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)]"
                              }`}
                            >
                              <NetworkIcon network={m.network} />
                              <span className="truncate font-mono-code">
                                {m.label}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {checkoutError && (
                      <div
                        role="alert"
                        className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--danger)]"
                      >
                        {checkoutError}
                      </div>
                    )}

                    <div className="pt-2 border-t border-[var(--border)] space-y-2.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-[var(--ink-muted)]">
                          {t("totalLabel")}
                        </span>
                        <span className="font-mono-code font-bold text-base text-[var(--ink)] tabular-nums">
                          {formatPriceUsdt(checkoutTotalCents)}
                        </span>
                      </div>

                      {user && (
                        <button
                          type="button"
                          disabled={checkoutBusy || outOfStock || !canPayWallet}
                          onClick={() => void handleCheckout("wallet")}
                          className="w-full min-h-11 px-4 inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] disabled:opacity-45 text-white text-sm font-semibold cursor-pointer"
                        >
                          <Wallet size={16} weight="duotone" aria-hidden="true" />
                          <span>
                            {canPayWallet
                              ? t("payWithWallet", {
                                  bal: formatPriceUsdt(user.walletBalanceCents),
                                })
                              : t("insufficientWallet", {
                                  bal: formatPriceUsdt(user.walletBalanceCents),
                                })}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={
                          checkoutBusy ||
                          outOfStock ||
                          initialPaymentMethods.length === 0
                        }
                        onClick={() => void handleCheckout("crypto")}
                        className={`w-full min-h-11 px-4 inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-45 ${
                          user && canPayWallet
                            ? "border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--violet-brand)] text-[var(--ink)]"
                            : "bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] text-white"
                        }`}
                      >
                        <QrCode size={16} weight="duotone" aria-hidden="true" />
                        <span>
                          {outOfStock
                            ? t("stockOut")
                            : checkoutBusy
                              ? t("creatingOrder")
                              : t("payWithCrypto")}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </section>
        ) : tab === "shop" ? (
          /* Shop Catalog Shelf */
          <section className="space-y-3.5">
            <div className="relative">
              <MagnifyingGlass
                size={16}
                weight="bold"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("searchPlaceholder")}
                className="w-full min-h-11 pl-9 pr-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => {
                  tmaHaptic("select");
                  setActiveCollection("all");
                }}
                className={`min-h-9 px-3 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  activeCollection === "all"
                    ? "bg-[var(--violet-cta)] border-[var(--violet-cta)] text-white"
                    : "bg-[var(--surface)] border-[var(--border)] text-[var(--ink-muted)]"
                }`}
              >
                {t("allCollections")} ({initialProducts.length})
              </button>
              {COLLECTION_ORDER.map((colId) => {
                const count = initialProducts.filter(
                  (p) => classifyProduct(p).collection === colId
                ).length;
                if (count === 0) return null;
                return (
                  <button
                    key={colId}
                    type="button"
                    onClick={() => {
                      tmaHaptic("select");
                      setActiveCollection(colId);
                    }}
                    className={`min-h-9 px-3 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      activeCollection === colId
                        ? "bg-[var(--violet-cta)] border-[var(--violet-cta)] text-white"
                        : "bg-[var(--surface)] border-[var(--border)] text-[var(--ink-muted)]"
                    }`}
                  >
                    {tCol(colId)} ({count})
                  </button>
                );
              })}
            </div>

            {filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-xs text-[var(--ink-muted)]">
                {t("emptyCatalog")}
              </div>
            ) : (
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
                {filteredProducts.map((p) => {
                  const meta = classifyProduct(p);
                  const title = cleanProductTitle(
                    isPt ? p.titlePt : p.titleEn
                  );
                  const oos =
                    p.availableStock !== null && p.availableStock <= 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        tmaHaptic("tap");
                        setSelectedProduct(p);
                      }}
                      className="rounded-xl border border-[var(--border)] hover:border-[var(--violet-brand)] bg-[var(--surface)] p-3.5 text-left flex flex-col justify-between gap-3 cursor-pointer transition-colors"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <BrandMark brandId={meta.brandId} size="sm" />
                          {p.featured && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[10px] font-semibold text-[var(--violet-brand)]">
                              <Sparkle
                                size={10}
                                weight="fill"
                                aria-hidden="true"
                              />
                              <span>Featured</span>
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-[var(--ink)] line-clamp-2 leading-snug">
                          {title}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2">
                        <span className="font-mono-code font-bold text-sm text-[var(--ink)] tabular-nums">
                          {formatPriceUsdt(p.priceCents)}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            oos
                              ? "bg-[var(--danger-bg)] text-[var(--danger)]"
                              : p.fulfillmentMode === "instant_code"
                                ? "bg-[var(--mint-bg)] text-[var(--mint-ink)]"
                                : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                          }`}
                        >
                          {oos
                            ? t("badgeOos")
                            : p.fulfillmentMode === "instant_code"
                              ? t("badgeInstant")
                              : t("badgeQueue")}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        ) : tab === "wallet" ? (
          /* Wallet Tab */
          <section className="space-y-4">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                {t("walletBalanceTitle")}
              </div>
              <div className="font-mono-code font-bold text-3xl text-[var(--ink)] tabular-nums">
                {user
                  ? formatPriceUsdt(user.walletBalanceCents)
                  : "0.00 USDT"}
              </div>
              <p className="text-xs text-[var(--ink-muted)]">
                {t("walletSubtitle")}
              </p>
            </div>

            {!user ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3 text-xs">
                <div className="font-bold text-sm text-[var(--ink)]">
                  {t("signInRequiredTitle")}
                </div>
                <p className="text-[var(--ink-muted)]">
                  {t("signInRequiredBody", { bot: `@${botHandle}` })}
                </p>
                <button
                  type="button"
                  onClick={() => tmaOpenExternal(`https://t.me/${botHandle}`)}
                  className="min-h-10 px-4 rounded-lg bg-[var(--violet-cta)] text-white font-semibold cursor-pointer"
                >
                  Open @{botHandle}
                </button>
              </div>
            ) : activeTopup ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono-code text-xs text-[var(--ink-muted)]">
                      {activeTopup.referenceNumber}
                    </div>
                    <div className="font-bold text-base text-[var(--ink)]">
                      {formatPriceUsdt(activeTopup.amountCents)} Top-Up
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-semibold ${
                      activeTopup.status === "confirmed"
                        ? "bg-[var(--mint-bg)] text-[var(--mint-ink)]"
                        : "bg-[var(--warning-bg)] text-[var(--warning-ink)]"
                    }`}
                  >
                    {activeTopup.status}
                  </span>
                </div>

                {activeTopup.status !== "confirmed" && activeTopup.qrSvg && (
                  <div className="flex flex-col items-center gap-2">
                    <div
                      className="p-3 rounded-xl bg-white border border-[var(--border)] w-44 h-44 [&>svg]:w-full [&>svg]:h-full"
                      dangerouslySetInnerHTML={{ __html: activeTopup.qrSvg }}
                    />
                    <span className="text-[11px] font-mono-code text-[var(--ink-muted)]">
                      {formatNetworkDisplay(activeTopup.network)}
                    </span>
                  </div>
                )}

                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-code font-bold text-[var(--ink)]">
                      {activeTopup.payAmount} {activeTopup.currency}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText("tuAddr", activeTopup.payAddress)
                      }
                      className="text-[var(--violet-brand)] font-semibold cursor-pointer"
                    >
                      {copiedKey === "tuAddr" ? t("copied") : t("copy")}
                    </button>
                  </div>
                  <div className="font-mono-code text-[11px] break-all text-[var(--ink-muted)]">
                    {activeTopup.payAddress}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {isSandbox && activeTopup.status !== "confirmed" && (
                    <button
                      type="button"
                      disabled={topupBusy}
                      onClick={() =>
                        void handleSandboxSimulateTopup(activeTopup.id)
                      }
                      className="flex-1 min-h-10 px-4 rounded-lg bg-[var(--violet-cta)] text-white text-xs font-semibold cursor-pointer"
                    >
                      {t("sandboxSimulatePaid")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTopup(null)}
                    className="min-h-10 px-4 rounded-lg border border-[var(--border)] text-xs font-semibold text-[var(--ink)] cursor-pointer"
                  >
                    {t("newTopupBtn")}
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleCreateTopup}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4"
              >
                <div className="text-sm font-bold text-[var(--ink)]">
                  {t("topupTitle")}
                </div>

                <div className="flex flex-wrap gap-2">
                  {["5", "10", "25", "50", "100"].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTopupAmountUsd(amt)}
                      className={`min-h-9 px-3 rounded-lg border font-mono-code text-xs font-bold cursor-pointer ${
                        topupAmountUsd === amt
                          ? "border-[var(--violet-brand)] bg-[var(--violet-cta)] text-white"
                          : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)]"
                      }`}
                    >
                      ${amt}
                    </button>
                  ))}
                </div>

                <div className="space-y-1 text-xs">
                  <label className="block font-semibold text-[var(--ink)]">
                    {t("customAmountLabel")}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    step="0.01"
                    value={topupAmountUsd}
                    onChange={(e) => setTopupAmountUsd(e.target.value)}
                    className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {initialPaymentMethods.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTopupMethodId(m.id)}
                      className={`min-h-10 px-2.5 rounded-lg border flex items-center gap-2 text-xs font-semibold cursor-pointer ${
                        topupMethodId === m.id
                          ? "border-[var(--violet-brand)] bg-[var(--surface-subtle)] text-[var(--ink)]"
                          : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)]"
                      }`}
                    >
                      <NetworkIcon network={m.network} />
                      <span className="truncate font-mono-code">
                        {formatMethodBadge(m.token, m.network)}
                      </span>
                    </button>
                  ))}
                </div>

                {topupError && (
                  <div className="text-xs font-semibold text-[var(--danger)]">
                    {topupError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={topupBusy || initialPaymentMethods.length === 0}
                  className="w-full min-h-11 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {topupBusy ? t("generatingInvoice") : t("createTopupBtn")}
                </button>
              </form>
            )}

            {walletTxs.length > 0 && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  {t("recentActivityTitle")}
                </div>
                <div className="divide-y divide-[var(--border)] text-xs">
                  {walletTxs.slice(0, 10).map((tx) => (
                    <div
                      key={tx.id}
                      className="py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--ink)]">
                          {tWallet(`types.${tx.type}`)}
                        </div>
                        <div className="text-[11px] text-[var(--ink-muted)] truncate">
                          {tx.note || new Date(tx.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <div
                        className={`font-mono-code font-bold tabular-nums shrink-0 ${
                          tx.amountCents >= 0
                            ? "text-[var(--mint-ink)]"
                            : "text-[var(--ink)]"
                        }`}
                      >
                        {tx.amountCents >= 0 ? "+" : "-"}
                        {formatPriceUsdt(Math.abs(tx.amountCents))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        ) : (
          /* Orders Tab */
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-base font-bold text-[var(--ink)]">
                {t("ordersTitle")}
              </h1>
              {user && (
                <button
                  type="button"
                  disabled={ordersLoading}
                  onClick={() => void refreshOrders(true)}
                  className="min-h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--ink)] cursor-pointer disabled:opacity-50"
                >
                  <ArrowsClockwise size={13} weight="bold" aria-hidden="true" />
                  <span>{t("refreshOrdersBtn")}</span>
                </button>
              )}
            </div>

            {!user ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 text-xs text-[var(--ink-muted)]">
                {t("signInRequiredBody", { bot: `@${botHandle}` })}
              </div>
            ) : myOrders.length === 0 ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-xs text-[var(--ink-muted)]">
                {t("ordersEmpty")}
              </div>
            ) : (
              <div className="space-y-3">
                {myOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono-code text-[11px] text-[var(--ink-muted)]">
                          {ord.orderNumber} · {formatNetworkDisplay(ord.network)}
                        </div>
                        <div className="font-bold text-sm text-[var(--ink)]">
                          {cleanProductTitle(
                            isPt ? ord.productTitlePt : ord.productTitleEn
                          )}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
                          ord.fulfillmentStatus === "fulfilled"
                            ? "bg-[var(--mint-bg)] text-[var(--mint-ink)]"
                            : ord.paymentStatus === "expired"
                              ? "bg-[var(--danger-bg)] text-[var(--danger)]"
                              : "bg-[var(--surface-subtle)] text-[var(--ink)]"
                        }`}
                      >
                        {ord.fulfillmentStatus === "fulfilled"
                          ? t("statusDelivered")
                          : ord.paymentStatus}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                      <span>
                        Qty {ord.quantity} ·{" "}
                        <strong className="font-mono-code text-[var(--ink)] tabular-nums">
                          {formatPriceUsdt(ord.totalPriceCents)}
                        </strong>
                      </span>
                      <span>{new Date(ord.createdAt).toLocaleDateString()}</span>
                    </div>

                    {ord.deliveredPayload && (
                      <div className="rounded-lg border border-[#2DD4BF]/50 bg-[var(--mint-bg)] p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 font-semibold text-[var(--mint-ink)]">
                            <CheckCircle
                              size={13}
                              weight="fill"
                              aria-hidden="true"
                            />
                            <span>{t("deliveredVaultTitle")}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(ord.id, ord.deliveredPayload!)
                            }
                            className="font-semibold text-[var(--ink)] cursor-pointer"
                          >
                            {copiedKey === ord.id ? t("copied") : t("copy")}
                          </button>
                        </div>
                        <pre className="whitespace-pre-wrap break-all font-mono-code text-[11px] text-[var(--ink)] bg-[var(--surface)] rounded border border-[var(--border)] p-2">
                          {ord.deliveredPayload}
                        </pre>
                      </div>
                    )}

                    {ord.paymentStatus === "pending" &&
                      ord.paymentProvider !== "wallet" && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveInvoice({
                              id: ord.id,
                              orderNumber: ord.orderNumber,
                              productTitle: cleanProductTitle(
                                isPt ? ord.productTitlePt : ord.productTitleEn
                              ),
                              totalPriceCents: ord.totalPriceCents,
                              currency: ord.currency,
                              network: ord.network,
                              payAddress: ord.payAddress,
                              payAmount: ord.payAmount,
                              paymentStatus: ord.paymentStatus,
                              fulfillmentStatus: ord.fulfillmentStatus,
                              deliveredPayload: ord.deliveredPayload,
                              expiresAt: ord.expiresAt,
                              customerEmail: user.email,
                              qrSvg: null,
                            });
                          }}
                          className="min-h-8 px-3 inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg)] font-semibold text-[var(--ink)] cursor-pointer"
                        >
                          <Clock size={12} aria-hidden="true" />
                          <span>{t("viewInvoiceBtn")}</span>
                        </button>
                      )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Fixed Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mini App navigation"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border)] bg-[var(--surface)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-2xl mx-auto grid grid-cols-3 h-14">
          <button
            type="button"
            onClick={() => {
              tmaHaptic("tap");
              setActiveInvoice(null);
              setTab("shop");
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
              tab === "shop"
                ? "text-[var(--violet-brand)]"
                : "text-[var(--ink-muted)]"
            }`}
          >
            <ShoppingBag
              size={20}
              weight={tab === "shop" ? "duotone" : "regular"}
              aria-hidden="true"
            />
            <span>{t("navShop")}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              tmaHaptic("tap");
              setActiveInvoice(null);
              setSelectedProduct(null);
              setTab("wallet");
              if (user) void refreshWallet();
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
              tab === "wallet"
                ? "text-[var(--violet-brand)]"
                : "text-[var(--ink-muted)]"
            }`}
          >
            <Wallet
              size={20}
              weight={tab === "wallet" ? "duotone" : "regular"}
              aria-hidden="true"
            />
            <span>{t("navWallet")}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              tmaHaptic("tap");
              setActiveInvoice(null);
              setSelectedProduct(null);
              setTab("orders");
              if (user) void refreshOrders(true);
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
              tab === "orders"
                ? "text-[var(--violet-brand)]"
                : "text-[var(--ink-muted)]"
            }`}
          >
            <Package
              size={20}
              weight={tab === "orders" ? "duotone" : "regular"}
              aria-hidden="true"
            />
            <span>{t("navOrders")}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
