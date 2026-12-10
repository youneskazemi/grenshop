"use client";

import { useEffect, useState } from "react";
import { List, Moon, SignOut, Sun, X } from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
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
  } | null;
}

function formatUserLabel(user: NonNullable<SiteHeaderProps["sessionUser"]>) {
  if (user.email.endsWith("@telegram.grenshop.local")) {
    return user.telegramUsername ? `@${user.telegramUsername}` : user.name;
  }
  return user.email;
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
          <div
            className="inline-flex items-center rounded-lg border border-[#374151] bg-[#1F2937] p-0.5 text-xs font-semibold"
            role="group"
            aria-label="Language"
          >
            <Link
              href={pathname}
              locale="en"
              className={`px-2.5 py-1.5 rounded-md transition-colors ${
                locale === "en"
                  ? "bg-[#7C3AED] text-white"
                  : "text-gray-300 hover:text-white"
              }`}
            >
              EN
            </Link>
            <Link
              href={pathname}
              locale="pt-BR"
              className={`px-2.5 py-1.5 rounded-md transition-colors ${
                locale === "pt-BR"
                  ? "bg-[#7C3AED] text-white"
                  : "text-gray-300 hover:text-white"
              }`}
            >
              PT-BR
            </Link>
          </div>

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
              <span className="text-xs text-gray-300 max-w-[160px] truncate">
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
            <div className="inline-flex items-center rounded-lg border border-[#374151] bg-[#1F2937] p-0.5 text-xs font-semibold">
              <Link
                href={pathname}
                locale="en"
                className={`min-h-10 px-3 inline-flex items-center rounded-md ${
                  locale === "en" ? "bg-[#7C3AED] text-white" : "text-gray-300"
                }`}
              >
                EN
              </Link>
              <Link
                href={pathname}
                locale="pt-BR"
                className={`min-h-10 px-3 inline-flex items-center rounded-md ${
                  locale === "pt-BR" ? "bg-[#7C3AED] text-white" : "text-gray-300"
                }`}
              >
                PT-BR
              </Link>
            </div>

            {sessionUser ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-11 px-4 inline-flex items-center gap-1.5 rounded-lg border border-[#374151] text-sm font-medium text-gray-200 cursor-pointer"
              >
                <SignOut size={16} weight="bold" aria-hidden="true" />
                <span>{t("signOut")}</span>
              </button>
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
