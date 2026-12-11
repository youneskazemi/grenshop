"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

interface StorefrontShellProps {
  locale: string;
  sessionUser: {
    id: string;
    name: string;
    email: string;
    role: string;
    telegramUsername?: string | null;
    walletBalanceCents?: number;
  } | null;
  children: ReactNode;
}

export function StorefrontShell({
  locale,
  sessionUser,
  children,
}: StorefrontShellProps) {
  const pathname = usePathname() ?? "";
  const isMiniAppRoute = /^\/(en|pt-BR)\/tg(\/|$)/.test(pathname);

  if (isMiniAppRoute) {
    return <div className="min-h-screen flex flex-col">{children}</div>;
  }

  return (
    <>
      <SiteHeader locale={locale} sessionUser={sessionUser} />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </>
  );
}
