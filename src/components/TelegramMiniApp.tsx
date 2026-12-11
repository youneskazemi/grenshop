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
  ArrowRight,
  ArrowsClockwise,
  CaretDown,
  CaretLeft,
  CaretRight,
  Check,
  CheckCircle,
  Clock,
  Cloud,
  Code,
  Copy,
  FilmStrip,
  Gift,
  Headset,
  ImageSquare,
  Key,
  Lightning,
  MagnifyingGlass,
  Moon,
  MusicNotes,
  Package,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Sparkle,
  Sun,
  Wallet,
  Warning,
  X,
} from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { BrandLogo } from "@/components/BrandLogo";
import { BrandMark } from "@/components/BrandMark";
import { LocaleFlag } from "@/components/LocaleFlag";
import { NetworkIcon } from "@/components/NetworkIcon";
import { ProductArtwork } from "@/components/ProductArtwork";
import { useTheme } from "@/components/ThemeProvider";
import { useCopyToast } from "@/components/ToastProvider";
import { usePathname, useRouter } from "@/i18n/navigation";
import { LOCALE_META } from "@/i18n/routing";
import type { ProductWithStock } from "@/lib/catalog";
import { formatPriceUsdt } from "@/lib/format";
import {
  formatMethodBadge,
  formatNetworkDisplay,
  type PaymentMethodDTO,
} from "@/lib/payments/presets";
import {
  buildPageNumbers,
  classifyProduct,
  cleanProductTitle,
  COLLECTION_ORDER,
  parseProductDescription,
  type BrandId,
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
const TMA_PER_PAGE = 12;

function formatCountdown(expiresAtIso: string, nowMs: number): string | null {
  const diffSec = Math.floor((new Date(expiresAtIso).getTime() - nowMs) / 1000);
  if (!Number.isFinite(diffSec) || diffSec <= 0) return null;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function renderCollectionIcon(id: StorefrontCollectionId) {
  switch (id) {
    case "ai_tools":
      return <Sparkle size={13} weight="duotone" aria-hidden="true" />;
    case "ai_media":
      return <FilmStrip size={13} weight="duotone" aria-hidden="true" />;
    case "design_editing":
      return <ImageSquare size={13} weight="duotone" aria-hidden="true" />;
    case "vpn_security":
      return <ShieldCheck size={13} weight="duotone" aria-hidden="true" />;
    case "streaming":
      return <MusicNotes size={13} weight="duotone" aria-hidden="true" />;
    case "software_office":
      return <Key size={13} weight="duotone" aria-hidden="true" />;
    case "cloud_accounts":
      return <Cloud size={13} weight="duotone" aria-hidden="true" />;
    case "gift_cards":
      return <Gift size={13} weight="duotone" aria-hidden="true" />;
  }
}

export function TelegramMiniApp({
  locale,
  initialProducts,
  initialPaymentMethods,
  initialUser,
  isSandbox,
  startParamFromUrl,
}: TelegramMiniAppProps) {
  const t = useTranslations("tma");
  const tCatalog = useTranslations("catalog");
  const tWallet = useTranslations("wallet");
  const { theme, toggleTheme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const isPt = locale === "pt-BR";
  const catalogTopRef = useRef<HTMLDivElement | null>(null);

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
  const [activeBrand, setActiveBrand] = useState<"all" | BrandId>("all");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"featured" | "price_asc" | "price_desc">(
    "featured"
  );
  const [currentPage, setCurrentPage] = useState(1);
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
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [invoiceRefreshing, setInvoiceRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const deepLinkAppliedRef = useRef(false);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        langMenuRef.current &&
        !langMenuRef.current.contains(e.target as Node)
      ) {
        setLangMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [langMenuOpen]);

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

  const refreshActiveInvoice = useCallback(
    async (orderId: string, email: string) => {
      setInvoiceRefreshing(true);
      try {
        const res = await fetch(
          `/api/orders/${orderId}?email=${encodeURIComponent(email)}`,
          { headers: authHeaders(), cache: "no-store" }
        );
        if (!res.ok) return;
        const json = (await res.json()) as {
          qrSvg?: string | null;
          order?: {
            paymentStatus: string;
            fulfillmentStatus: string;
            deliveredPayload: string | null;
          };
        };
        if (!json.order) return;
        setActiveInvoice((prev) =>
          prev && prev.id === orderId
            ? {
                ...prev,
                paymentStatus: json.order!.paymentStatus,
                fulfillmentStatus: json.order!.fulfillmentStatus,
                deliveredPayload: json.order!.deliveredPayload,
                qrSvg: json.qrSvg ?? prev.qrSvg,
              }
            : prev
        );
        if (json.order.fulfillmentStatus === "fulfilled") {
          tmaHaptic("success");
          void refreshOrders();
        }
      } finally {
        setInvoiceRefreshing(false);
      }
    },
    [authHeaders, refreshOrders]
  );

  // Live 1s countdown clock only while an active invoice or top-up is pending
  useEffect(() => {
    const needsTick =
      (activeInvoice && activeInvoice.paymentStatus === "pending") ||
      (activeTopup && activeTopup.status !== "confirmed");
    if (!needsTick) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeInvoice, activeTopup]);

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
        qrSvg?: string | null;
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
              qrSvg: json.qrSvg ?? prev.qrSvg,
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

  const copyWithToast = useCopyToast();
  const copyText = async (key: string, text: string) => {
    if (!(await copyWithToast(text))) return;
    tmaHaptic("select");
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const availableBrands = useMemo(() => {
    const counts = new Map<
      BrandId,
      { id: BrandId; label: string; count: number }
    >();
    for (const p of initialProducts) {
      const meta = classifyProduct(p);
      if (activeCollection !== "all" && meta.collection !== activeCollection) {
        continue;
      }
      const prev = counts.get(meta.brandId);
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(meta.brandId, {
          id: meta.brandId,
          label: meta.brandLabel,
          count: 1,
        });
      }
    }
    return Array.from(counts.values()).sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label)
    );
  }, [activeCollection, initialProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = initialProducts.filter((p) => {
      const meta = classifyProduct(p);
      if (activeCollection !== "all" && meta.collection !== activeCollection) {
        return false;
      }
      if (activeBrand !== "all" && meta.brandId !== activeBrand) {
        return false;
      }
      if (inStockOnly && p.availableStock !== null && p.availableStock <= 0) {
        return false;
      }
      if (!q) return true;
      return (
        p.titleEn.toLowerCase().includes(q) ||
        p.titlePt.toLowerCase().includes(q) ||
        meta.brandLabel.toLowerCase().includes(q) ||
        p.summaryEn.toLowerCase().includes(q)
      );
    });

    if (sortBy === "price_asc") {
      return [...matched].sort((a, b) => a.priceCents - b.priceCents);
    }
    if (sortBy === "price_desc") {
      return [...matched].sort((a, b) => b.priceCents - a.priceCents);
    }
    return [...matched].sort((a, b) => {
      const aOos = a.availableStock !== null && a.availableStock <= 0 ? 1 : 0;
      const bOos = b.availableStock !== null && b.availableStock <= 0 ? 1 : 0;
      if (aOos !== bOos) return aOos - bOos;
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return a.priceCents - b.priceCents;
    });
  }, [
    activeBrand,
    activeCollection,
    inStockOnly,
    initialProducts,
    searchQuery,
    sortBy,
  ]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredProducts.length / TMA_PER_PAGE)
  );
  const safePage = Math.min(currentPage, totalPages);
  const pagedProducts = useMemo(() => {
    const start = (safePage - 1) * TMA_PER_PAGE;
    return filteredProducts.slice(start, start + TMA_PER_PAGE);
  }, [filteredProducts, safePage]);

  const pageNumbers = useMemo(
    () => buildPageNumbers(safePage, totalPages),
    [safePage, totalPages]
  );

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    activeCollection !== "all" ||
    activeBrand !== "all" ||
    inStockOnly ||
    sortBy !== "featured";

  const pendingOrdersCount = useMemo(
    () =>
      myOrders.filter(
        (o) =>
          o.paymentStatus === "pending" ||
          o.paymentStatus === "confirming" ||
          (o.paymentStatus === "confirmed" && o.fulfillmentStatus !== "fulfilled")
      ).length,
    [myOrders]
  );

  const changePage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    tmaHaptic("select");
    catalogTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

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
  const activeLocaleMeta =
    LOCALE_META.find((l) => l.code === locale) ??
    LOCALE_META.find((l) => l.code === "en")!;

  return (
    <div className="min-h-[var(--tg-viewport-stable-height,100dvh)] w-full overflow-x-clip bg-[var(--bg)] text-[var(--ink)] flex flex-col">
      {/* Sticky Mini App Header */}
      <header
        style={{
          paddingTop:
            "calc(var(--tg-safe-area-inset-top, 0px) + var(--tg-content-safe-area-inset-top, 0px))",
        }}
        className="sticky top-0 z-30 bg-[var(--midnight)]/95 backdrop-blur-md text-white border-b border-white/10"
      >
        <div className="w-full max-w-5xl mx-auto px-3.5 sm:px-5 h-14 flex items-center justify-between gap-2">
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
                toggleTheme();
              }}
              aria-label={t("toggleThemeAria")}
              className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/15 text-white cursor-pointer"
            >
              {theme === "dark" ? (
                <Sun size={15} weight="duotone" aria-hidden="true" />
              ) : (
                <Moon size={15} weight="duotone" aria-hidden="true" />
              )}
            </button>

            <div className="relative" ref={langMenuRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={langMenuOpen}
                aria-label={`Language: ${activeLocaleMeta.nativeLabel}`}
                onClick={() => {
                  tmaHaptic("tap");
                  setLangMenuOpen((v) => !v);
                }}
                className="min-h-9 px-2 inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white cursor-pointer"
              >
                <LocaleFlag locale={activeLocaleMeta.code} />
                <span dir="ltr">{activeLocaleMeta.shortLabel}</span>
                <CaretDown size={11} weight="bold" aria-hidden="true" />
              </button>

              {langMenuOpen && (
                <div
                  role="menu"
                  className="absolute end-0 mt-1.5 w-56 max-h-72 overflow-y-auto no-scrollbar rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 z-40"
                >
                  {LOCALE_META.map((item) => {
                    const active = item.code === locale;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          tmaHaptic("select");
                          setLangMenuOpen(false);
                          if (!active) {
                            router.replace(pathname, { locale: item.code });
                          }
                        }}
                        className={`w-full min-h-9 px-2.5 rounded-lg flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer ${
                          active
                            ? "bg-[var(--surface-subtle)] text-[var(--violet-brand)]"
                            : "text-[var(--ink)] hover:bg-[var(--bg)]"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <LocaleFlag locale={item.code} />
                          <span className="truncate">{item.nativeLabel}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span
                            dir="ltr"
                            className="font-mono-code text-[10px] text-[var(--ink-muted)]"
                          >
                            {item.shortLabel}
                          </span>
                          {active && (
                            <Check size={13} weight="bold" aria-hidden="true" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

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
      <main className="flex-1 w-full max-w-5xl mx-auto px-3.5 sm:px-5 pt-4 pb-24 space-y-4">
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
          <section className="max-w-2xl mx-auto space-y-4">
            <button
              type="button"
              onClick={() => setActiveInvoice(null)}
              className="min-h-10 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              <ArrowLeft size={14} weight="bold" aria-hidden="true" />
              <span>{t("backToProduct")}</span>
            </button>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-mono-code text-xs text-[var(--ink-muted)]">
                    {activeInvoice.orderNumber}
                  </div>
                  <h1 className="text-base font-bold text-[var(--ink)]">
                    {activeInvoice.productTitle}
                  </h1>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeInvoice.fulfillmentStatus !== "fulfilled" &&
                    activeInvoice.paymentStatus === "pending" && (() => {
                      const remaining = formatCountdown(
                        activeInvoice.expiresAt,
                        nowMs
                      );
                      return (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--surface-subtle)] border border-[var(--border)] font-mono-code text-[11px] font-semibold text-[var(--ink-muted)] tabular-nums">
                          <Clock size={12} aria-hidden="true" />
                          <span>
                            {remaining
                              ? t("invoiceExpiresIn", { time: remaining })
                              : t("invoiceExpired")}
                          </span>
                        </span>
                      );
                    })()}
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

                  {activeInvoice.fulfillmentStatus !== "fulfilled" && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        disabled={invoiceRefreshing}
                        onClick={() =>
                          void refreshActiveInvoice(
                            activeInvoice.id,
                            activeInvoice.customerEmail
                          )
                        }
                        className="flex-1 min-h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--violet-brand)] text-xs font-semibold text-[var(--ink)] cursor-pointer disabled:opacity-50"
                      >
                        <ArrowsClockwise
                          size={14}
                          weight="bold"
                          className={invoiceRefreshing ? "animate-spin" : ""}
                          aria-hidden="true"
                        />
                        <span>{t("checkStatusBtn")}</span>
                      </button>
                      {isSandbox && activeInvoice.paymentStatus === "pending" && (
                        <button
                          type="button"
                          disabled={checkoutBusy}
                          onClick={() =>
                            void handleSandboxSimulateOrder(activeInvoice)
                          }
                          className="flex-1 min-h-10 px-4 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {t("sandboxSimulatePaid")}
                        </button>
                      )}
                    </div>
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
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  <div className="lg:col-span-7 rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                    <ProductArtwork
                      imageUrl={p.imageUrl}
                      brandId={meta.brandId}
                      brandLabel={meta.brandLabel}
                      collectionLabel={tCatalog(`collection_${meta.collection}`)}
                      title={title}
                      variant="detail"
                    />
                    <div className="p-4 sm:p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                            {meta.brandLabel} · {tCatalog(`collection_${meta.collection}`)}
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

                      {parsedDesc.vpnRequired && (
                        <div className="rounded-lg border border-[var(--warning-ink)]/30 bg-[var(--warning-bg)] px-3 py-2.5 flex items-start gap-2 text-xs text-[var(--warning-ink)]">
                          <Warning
                            size={15}
                            weight="fill"
                            className="shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <div>
                            <div className="font-bold">
                              {t("vpnRequiredTitle")}
                            </div>
                            <p className="opacity-90 leading-snug">
                              {t("vpnRequiredBody")}
                            </p>
                          </div>
                        </div>
                      )}

                      {parsedDesc.apiBaseUrl && (
                        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                              <Code size={12} weight="bold" aria-hidden="true" />
                              <span>{t("apiEndpointLabel")}</span>
                            </div>
                            <div className="font-mono-code text-[11px] text-[var(--ink)] truncate">
                              {parsedDesc.apiBaseUrl}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              copyText("apiBase", parsedDesc.apiBaseUrl!)
                            }
                            className="min-h-8 px-2.5 shrink-0 inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[11px] font-semibold text-[var(--ink)] cursor-pointer"
                          >
                            {copiedKey === "apiBase" ? (
                              <Check size={12} weight="bold" aria-hidden="true" />
                            ) : (
                              <Copy size={12} aria-hidden="true" />
                            )}
                            <span>
                              {copiedKey === "apiBase" ? t("copied") : t("copy")}
                            </span>
                          </button>
                        </div>
                      )}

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
                  <div className="lg:col-span-5 lg:sticky lg:top-20 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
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
                                {t("monthsShort", { count: m })}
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

                      {user &&
                        (canPayWallet ? (
                          <button
                            type="button"
                            disabled={checkoutBusy || outOfStock}
                            onClick={() => void handleCheckout("wallet")}
                            className="w-full min-h-11 px-4 inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] disabled:opacity-45 text-white text-sm font-semibold cursor-pointer"
                          >
                            <Wallet size={16} weight="duotone" aria-hidden="true" />
                            <span>
                              {t("payWithWallet", {
                                bal: formatPriceUsdt(user.walletBalanceCents),
                              })}
                            </span>
                          </button>
                        ) : (
                          !outOfStock && (
                            <button
                              type="button"
                              onClick={() => {
                                tmaHaptic("tap");
                                const shortfallUsd = Math.max(
                                  1,
                                  Math.ceil(
                                    (checkoutTotalCents -
                                      user.walletBalanceCents) /
                                      100
                                  )
                                );
                                setTopupAmountUsd(String(shortfallUsd));
                                setSelectedProduct(null);
                                setActiveInvoice(null);
                                setTab("wallet");
                              }}
                              className="w-full min-h-11 px-4 inline-flex items-center justify-between gap-2 rounded-lg border border-[var(--violet-brand)]/50 bg-[var(--surface-subtle)] hover:border-[var(--violet-brand)] text-[var(--ink)] text-xs font-semibold cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-2">
                                <Wallet
                                  size={15}
                                  weight="duotone"
                                  className="text-[var(--violet-brand)]"
                                  aria-hidden="true"
                                />
                                <span>
                                  {t("topupWalletShortcut", {
                                    bal: formatPriceUsdt(
                                      user.walletBalanceCents
                                    ),
                                  })}
                                </span>
                              </span>
                              <ArrowRight
                                size={14}
                                weight="bold"
                                aria-hidden="true"
                              />
                            </button>
                          )
                        ))}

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
          <section ref={catalogTopRef} className="space-y-3">
            {/* Compact Live Counter Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                <span className="h-2 w-2 rounded-full bg-[var(--mint)]" />
                <span className="tabular-nums">
                  {t("liveItemsCount", { count: initialProducts.length })}
                </span>
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {initialPaymentMethods.slice(0, 3).map((m) => (
                  <span
                    key={m.id}
                    className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] font-mono-code text-[10px] font-semibold text-[var(--ink)]"
                  >
                    {formatMethodBadge(m.token, m.network)}
                  </span>
                ))}
              </div>
            </div>

            {/* Search */}
            <div className="relative">
              <MagnifyingGlass
                size={16}
                weight="bold"
                className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder={t("searchPlaceholder")}
                className="w-full min-h-11 ps-9 pe-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchQuery("");
                    setCurrentPage(1);
                  }}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  <X size={15} weight="bold" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Collections Row */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => {
                  tmaHaptic("select");
                  setActiveCollection("all");
                  setActiveBrand("all");
                  setCurrentPage(1);
                }}
                className={`min-h-9 px-3 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  activeCollection === "all"
                    ? "bg-[var(--violet-cta)] border-[var(--violet-cta)] text-white"
                    : "bg-[var(--surface)] border-[var(--border)] text-[var(--ink-muted)] hover:border-[var(--violet-brand)]"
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
                      setActiveBrand("all");
                      setCurrentPage(1);
                    }}
                    className={`min-h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      activeCollection === colId
                        ? "bg-[var(--violet-cta)] border-[var(--violet-cta)] text-white"
                        : "bg-[var(--surface)] border-[var(--border)] text-[var(--ink-muted)] hover:border-[var(--violet-brand)]"
                    }`}
                  >
                    {renderCollectionIcon(colId)}
                    <span>
                      {tCatalog(`collection_${colId}`)} ({count})
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Brand / Model Quick Filter Pills (ChatGPT, Claude, Gemini, Grok, etc.) */}
            {availableBrands.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => {
                    tmaHaptic("select");
                    setActiveBrand("all");
                    setCurrentPage(1);
                  }}
                  className={`min-h-8 px-2.5 rounded-md border text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                    activeBrand === "all"
                      ? "bg-[var(--midnight)] dark:bg-[var(--surface-subtle)] border-[var(--violet-brand)] text-white dark:text-[var(--ink)]"
                      : "bg-[var(--surface)] border-[var(--border)] text-[var(--ink-muted)] hover:border-[var(--violet-brand)]"
                  }`}
                >
                  {t("allBrands")}
                </button>
                {availableBrands.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      tmaHaptic("select");
                      setActiveBrand(activeBrand === b.id ? "all" : b.id);
                      setCurrentPage(1);
                    }}
                    className={`min-h-8 px-2.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      activeBrand === b.id
                        ? "bg-[var(--violet-cta)] border-[var(--violet-cta)] text-white"
                        : "bg-[var(--surface)] border-[var(--border)] text-[var(--ink)] hover:border-[var(--violet-brand)]"
                    }`}
                  >
                    <BrandMark brandId={b.id} size="xs" />
                    <span>{b.label}</span>
                    <span className="opacity-70 tabular-nums">{b.count}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Controls Row: In-Stock Toggle, Sort & Reset */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    tmaHaptic("select");
                    setInStockOnly((v) => !v);
                    setCurrentPage(1);
                  }}
                  className={`min-h-8 px-2.5 rounded-md border text-[11px] font-semibold cursor-pointer ${
                    inStockOnly
                      ? "bg-[var(--mint-bg)] border-[#2DD4BF] text-[var(--mint-ink)]"
                      : "bg-[var(--surface)] border-[var(--border)] text-[var(--ink-muted)]"
                  }`}
                >
                  {t("inStockOnly")}
                </button>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      tmaHaptic("tap");
                      setSearchQuery("");
                      setActiveCollection("all");
                      setActiveBrand("all");
                      setInStockOnly(false);
                      setSortBy("featured");
                      setCurrentPage(1);
                    }}
                    className="min-h-8 px-2.5 rounded-md border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--violet-brand)] text-[11px] font-semibold text-[var(--ink-muted)] cursor-pointer"
                  >
                    {t("resetFilters")}
                  </button>
                )}
              </div>

              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(
                    e.target.value as "featured" | "price_asc" | "price_desc"
                  );
                  setCurrentPage(1);
                }}
                className="min-h-8 px-2.5 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[11px] font-semibold text-[var(--ink)]"
              >
                <option value="featured">{t("sortFeatured")}</option>
                <option value="price_asc">{t("sortPriceAsc")}</option>
                <option value="price_desc">{t("sortPriceDesc")}</option>
              </select>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-xs text-[var(--ink-muted)]">
                {t("emptyCatalog")}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {pagedProducts.map((p) => {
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
                        className="rounded-xl border border-[var(--border)] hover:border-[var(--violet-brand)] bg-[var(--surface)] overflow-hidden p-0 text-left flex flex-col justify-between cursor-pointer transition-colors"
                      >
                        <ProductArtwork
                          compact
                          imageUrl={p.imageUrl}
                          brandId={meta.brandId}
                          brandLabel={meta.brandLabel}
                          collectionLabel={tCatalog(
                            `collection_${meta.collection}`
                          )}
                          title={title}
                          badge={
                            p.featured ? (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--surface)]/95 border border-[var(--border)] text-[10px] font-semibold text-[var(--violet-brand)]">
                                <Sparkle
                                  size={10}
                                  weight="fill"
                                  aria-hidden="true"
                                />
                                <span>{t("badgeFeatured")}</span>
                              </span>
                            ) : undefined
                          }
                        />

                        <div className="p-3 flex-1 flex flex-col justify-between gap-2.5 w-full">
                          <div className="space-y-1.5">
                            <div className="text-sm font-bold text-[var(--ink)] line-clamp-2 leading-snug">
                              {title}
                            </div>
                            {(meta.duration || p.availableStock !== null) && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--ink-muted)] font-mono-code tabular-nums">
                                {meta.duration && <span>{meta.duration}</span>}
                                {meta.duration && p.availableStock !== null && (
                                  <span>·</span>
                                )}
                                {p.availableStock !== null && (
                                  <span>
                                    {p.availableStock > 0
                                      ? t("stockLeftShort", {
                                          count: p.availableStock,
                                        })
                                      : t("badgeOos")}
                                  </span>
                                )}
                              </div>
                            )}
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
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Pagination Bar */}
                {totalPages > 1 && (
                  <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs">
                    <span className="text-[var(--ink-muted)] font-mono-code tabular-nums">
                      {t("showingRange", {
                        start: (safePage - 1) * TMA_PER_PAGE + 1,
                        end: Math.min(
                          safePage * TMA_PER_PAGE,
                          filteredProducts.length
                        ),
                        total: filteredProducts.length,
                      })}
                    </span>
                    <div className="flex flex-wrap items-center justify-center gap-1">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => changePage(safePage - 1)}
                        aria-label={t("prevPage")}
                        className="min-h-10 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--ink)] disabled:opacity-40 cursor-pointer"
                      >
                        <CaretLeft size={14} weight="bold" aria-hidden="true" />
                        <span>{t("prevPage")}</span>
                      </button>
                      {pageNumbers.map((item, idx) =>
                        item === "ellipsis" ? (
                          <span
                            key={`e-${idx}`}
                            className="px-1.5 text-[var(--ink-muted)]"
                          >
                            ...
                          </span>
                        ) : (
                          <button
                            key={item}
                            type="button"
                            onClick={() => changePage(item)}
                            className={`min-h-10 min-w-10 px-2 rounded-lg border font-mono-code text-xs font-bold tabular-nums cursor-pointer ${
                              safePage === item
                                ? "bg-[var(--violet-cta)] border-[var(--violet-cta)] text-white"
                                : "bg-[var(--surface)] border-[var(--border)] text-[var(--ink)] hover:border-[var(--violet-brand)]"
                            }`}
                          >
                            {item}
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => changePage(safePage + 1)}
                        aria-label={t("nextPage")}
                        className="min-h-10 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--ink)] disabled:opacity-40 cursor-pointer"
                      >
                        <span>{t("nextPage")}</span>
                        <CaretRight size={14} weight="bold" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        ) : tab === "wallet" ? (
          /* Wallet Tab */
          !user ? (
            <section className="max-w-xl mx-auto space-y-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  {t("walletBalanceTitle")}
                </div>
                <div className="font-mono-code font-bold text-3xl text-[var(--ink)] tabular-nums">
                  0.00 USDT
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  {t("walletSubtitle")}
                </p>
              </div>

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
                  {t("openBotBtn", { bot: `@${botHandle}` })}
                </button>
              </div>
            </section>
          ) : (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    {t("walletBalanceTitle")}
                  </div>
                  <div className="font-mono-code font-bold text-3xl text-[var(--ink)] tabular-nums">
                    {formatPriceUsdt(user.walletBalanceCents)}
                  </div>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {t("walletSubtitle")}
                  </p>
                </div>

                {activeTopup ? (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono-code text-xs text-[var(--ink-muted)]">
                          {activeTopup.referenceNumber}
                        </div>
                        <div className="font-bold text-base text-[var(--ink)]">
                          {t("topupHeading", {
                            amount: formatPriceUsdt(activeTopup.amountCents),
                          })}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {activeTopup.status !== "confirmed" && (() => {
                          const remaining = formatCountdown(
                            activeTopup.expiresAt,
                            nowMs
                          );
                          return (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border)] font-mono-code text-[11px] font-semibold text-[var(--ink-muted)] tabular-nums">
                              <Clock size={11} aria-hidden="true" />
                              <span>
                                {remaining
                                  ? t("invoiceExpiresIn", { time: remaining })
                                  : t("invoiceExpired")}
                              </span>
                            </span>
                          );
                        })()}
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
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4"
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
              </div>

              <div className="lg:col-span-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  {t("recentActivityTitle")}
                </div>
                {walletTxs.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)] py-2">
                    {t("walletNoActivity")}
                  </p>
                ) : (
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
                )}
              </div>
            </section>
          )
        ) : (
          /* Orders Tab */
          <section className="max-w-3xl mx-auto space-y-3">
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
                        {t("orderQtyShort", { qty: ord.quantity })} ·{" "}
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
                            void refreshActiveInvoice(ord.id, user.email);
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
        style={{
          paddingBottom:
            "calc(var(--tg-safe-area-inset-bottom, 0px) + env(safe-area-inset-bottom, 0px))",
        }}
        className="fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md"
      >
        <div className="w-full max-w-5xl mx-auto grid grid-cols-3 h-14">
          <button
            type="button"
            onClick={() => {
              tmaHaptic("tap");
              setActiveInvoice(null);
              setTab("shop");
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold border-t-2 cursor-pointer ${
              tab === "shop"
                ? "border-[var(--violet-brand)] text-[var(--violet-brand)]"
                : "border-transparent text-[var(--ink-muted)]"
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
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold border-t-2 cursor-pointer ${
              tab === "wallet"
                ? "border-[var(--violet-brand)] text-[var(--violet-brand)]"
                : "border-transparent text-[var(--ink-muted)]"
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
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold border-t-2 cursor-pointer ${
              tab === "orders"
                ? "border-[var(--violet-brand)] text-[var(--violet-brand)]"
                : "border-transparent text-[var(--ink-muted)]"
            }`}
          >
            <span className="relative">
              <Package
                size={20}
                weight={tab === "orders" ? "duotone" : "regular"}
                aria-hidden="true"
              />
              {pendingOrdersCount > 0 && (
                <span className="absolute -top-1 -right-2 min-w-4 h-4 px-1 rounded-full bg-[var(--violet-cta)] text-white font-mono-code text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {pendingOrdersCount > 9 ? "9+" : pendingOrdersCount}
                </span>
              )}
            </span>
            <span>{t("navOrders")}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
