"use client";

import { useEffect, useRef, useState } from "react";
import {
  CaretDown,
  Check,
  List,
  Moon,
  SignOut,
  Sun,
  Wallet,
  X,
} from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { formatPriceUsdt } from "@/lib/format";
import { BrandLogo } from "./BrandLogo";
import { useTheme } from "./ThemeProvider";

interface SiteHeaderProps {
  locale: string;
  sessionUser: {
    id: string;
    name: string;
    email: string;
    role: string;
    telegramUsername?: string | null;
    walletBalanceCents?: number;
  } | null;
}

function formatUserLabel(user: NonNullable<SiteHeaderProps["sessionUser"]>) {
  if (user.email.endsWith("@telegram.grenshop.local")) {
    return user.telegramUsername ? `@${user.telegramUsername}` : user.name;
  }
  return user.email;
}

function LocaleFlag({ locale }: { locale: "en" | "pt-BR" }) {
  if (locale === "pt-BR") {
    return (
      <svg
        viewBox="0 0 24 16"
        className="w-4 h-3 rounded-[2px] shrink-0 overflow-hidden border border-white/15"
        aria-hidden="true"
      >
        <rect width="24" height="16" fill="#009C3B" />
        <polygon points="12,2 21.5,8 12,14 2.5,8" fill="#FFDF00" />
        <circle cx="12" cy="8" r="3.6" fill="#002776" />
        <path
          d="M8.7 7.6c2-.9 4.6-.7 6.5.5"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="0.7"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 16"
      className="w-4 h-3 rounded-[2px] shrink-0 overflow-hidden border border-white/15"
      aria-hidden="true"
    >
      <rect width="24" height="16" fill="#FFFFFF" />
      <rect y="0" width="24" height="2.3" fill="#B22234" />
      <rect y="4.6" width="24" height="2.3" fill="#B22234" />
      <rect y="9.2" width="24" height="2.3" fill="#B22234" />
      <rect y="13.7" width="24" height="2.3" fill="#B22234" />
      <rect width="10.5" height="9.2" fill="#3C3B6E" />
      <circle cx="3" cy="2.6" r="0.65" fill="#FFFFFF" />
      <circle cx="6.2" cy="2.6" r="0.65" fill="#FFFFFF" />
      <circle cx="4.6" cy="4.6" r="0.65" fill="#FFFFFF" />
      <circle cx="7.8" cy="4.6" r="0.65" fill="#FFFFFF" />
      <circle cx="3" cy="6.6" r="0.65" fill="#FFFFFF" />
      <circle cx="6.2" cy="6.6" r="0.65" fill="#FFFFFF" />
    </svg>
  );
}

const LOCALE_OPTIONS = [
  { code: "en" as const, shortLabel: "EN", nativeLabel: "English" },
  {
    code: "pt-BR" as const,
    shortLabel: "PT-BR",
    nativeLabel: "Português (Brasil)",
  },
];

function LanguageDropdown({
  locale,
  pathname,
  align = "right",
}: {
  locale: string;
  pathname: string;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname, locale]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const activeLocale =
    LOCALE_OPTIONS.find((opt) => opt.code === locale) ?? LOCALE_OPTIONS[0];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Language: ${activeLocale.nativeLabel}`}
        className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#374151] bg-[#1F2937] hover:border-[#8B5CF6] text-xs font-semibold text-gray-100 transition-colors cursor-pointer"
      >
        <LocaleFlag locale={activeLocale.code} />
        <span>{activeLocale.shortLabel}</span>
        <CaretDown
          size={13}
          weight="bold"
          aria-hidden="true"
          className={`text-gray-400 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Language"
          className={`absolute top-full mt-1.5 min-w-52 rounded-xl border border-[#374151] bg-[#111827] p-1.5 z-50 ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {LOCALE_OPTIONS.map((opt) => {
            const isSelected = opt.code === activeLocale.code;
            return (
              <Link
                key={opt.code}
                href={pathname}
                locale={opt.code}
                role="menuitem"
                onClick={() => setOpen(false)}
                className={`min-h-11 px-2.5 py-2 rounded-lg flex items-center justify-between gap-3 text-xs transition-colors ${
                  isSelected
                    ? "bg-[#7C3AED] text-white font-semibold"
                    : "text-gray-200 hover:bg-[#1F2937] hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <LocaleFlag locale={opt.code} />
                  <span className="truncate">{opt.nativeLabel}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`font-mono-code text-[11px] ${
                      isSelected ? "text-white/85" : "text-gray-400"
                    }`}
                  >
                    {opt.shortLabel}
                  </span>
                  {isSelected && (
                    <Check size={14} weight="bold" aria-hidden="true" />
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SiteHeader({ locale, sessionUser }: SiteHeaderProps) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const handleSignOut = async () => {
    await authClient.signOut();
    router.push("/");
    router.refresh();
  };

  const navItems = [
    { href: "/", label: t("catalog") },
    { href: "/guide", label: t("guide") },
    { href: "/orders", label: t("orders") },
    { href: "/wallet", label: t("wallet") },
    ...(sessionUser?.role === "admin"
      ? [{ href: "/admin", label: t("admin") }]
      : []),
  ];

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-40 bg-[#111827] text-white border-b border-[#1F2937]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-8 min-w-0">
          <Link
            href="/"
            className="shrink-0 rounded-md py-1 focus-visible:outline-2 focus-visible:outline-[#8B5CF6]"
          >
            <BrandLogo variant="dark-bg" size="sm" />
          </Link>

          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive(item.href)
                    ? "bg-[#1F2937] text-white"
                    : "text-gray-300 hover:text-white hover:bg-[#1F2937]/60"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="hidden md:flex items-center gap-2">
          <LanguageDropdown locale={locale} pathname={pathname} align="right" />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? t("themeToLight") : t("themeToDark")}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border border-[#374151] bg-[#1F2937] text-gray-200 hover:text-white hover:border-[#8B5CF6] transition-colors cursor-pointer"
          >
            {theme === "dark" ? (
              <Sun size={18} weight="bold" aria-hidden="true" />
            ) : (
              <Moon size={18} weight="bold" aria-hidden="true" />
            )}
          </button>

          {sessionUser ? (
            <div className="flex items-center gap-2 pl-1">
              <Link
                href="/wallet"
                className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#374151] bg-[#1F2937] hover:border-[#8B5CF6] text-xs font-semibold text-white tabular-nums transition-colors"
              >
                <Wallet size={15} weight="duotone" className="text-[#A78BFA]" aria-hidden="true" />
                <span>{formatPriceUsdt(sessionUser.walletBalanceCents ?? 0)}</span>
              </Link>
              <span className="text-xs text-gray-300 max-w-[140px] truncate">
                {formatUserLabel(sessionUser)}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#374151] text-sm font-medium text-gray-200 hover:text-white hover:border-[#8B5CF6] transition-colors cursor-pointer"
              >
                <SignOut size={16} weight="bold" aria-hidden="true" />
                <span>{t("signOut")}</span>
              </button>
            </div>
          ) : (
            <Link
              href="/auth"
              className="min-h-11 px-4 inline-flex items-center rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-sm font-semibold text-white transition-colors"
            >
              {t("signIn")}
            </Link>
          )}
        </div>

        <div className="flex md:hidden items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? t("themeToLight") : t("themeToDark")}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border border-[#374151] bg-[#1F2937] text-gray-200 cursor-pointer"
          >
            {theme === "dark" ? (
              <Sun size={18} weight="bold" aria-hidden="true" />
            ) : (
              <Moon size={18} weight="bold" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label={mobileOpen ? t("closeMenu") : t("menu")}
            aria-expanded={mobileOpen}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border border-[#374151] bg-[#1F2937] text-white cursor-pointer"
          >
            {mobileOpen ? (
              <X size={20} weight="bold" aria-hidden="true" />
            ) : (
              <List size={20} weight="bold" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#1F2937] bg-[#111827] px-4 py-4 space-y-2">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`min-h-11 px-3 flex items-center rounded-lg text-sm font-medium ${
                  isActive(item.href)
                    ? "bg-[#1F2937] text-white"
                    : "text-gray-300 hover:bg-[#1F2937]/60 hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="pt-3 border-t border-[#1F2937] flex items-center justify-between gap-3">
            <LanguageDropdown locale={locale} pathname={pathname} align="left" />

            {sessionUser ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/wallet"
                  className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#374151] bg-[#1F2937] text-xs font-semibold text-white tabular-nums"
                >
                  <Wallet size={15} weight="duotone" className="text-[#A78BFA]" aria-hidden="true" />
                  <span>{formatPriceUsdt(sessionUser.walletBalanceCents ?? 0)}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="min-h-11 px-4 inline-flex items-center gap-1.5 rounded-lg border border-[#374151] text-sm font-medium text-gray-200 cursor-pointer"
                >
                  <SignOut size={16} weight="bold" aria-hidden="true" />
                  <span>{t("signOut")}</span>
                </button>
              </div>
            ) : (
              <Link
                href="/auth"
                className="min-h-11 px-4 inline-flex items-center rounded-lg bg-[#7C3AED] text-sm font-semibold text-white"
              >
                {t("signIn")}
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
