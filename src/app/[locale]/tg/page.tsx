import Script from "next/script";
import { setRequestLocale } from "next-intl/server";
import { TelegramMiniApp } from "@/components/TelegramMiniApp";
import { getServerSession } from "@/lib/auth";
import { listProductsWithStock } from "@/lib/catalog";
import { getActivePaymentProviderName } from "@/lib/payments";
import { listEnabledPaymentMethods } from "@/lib/payments/methods";
import { getUserWalletBalance } from "@/lib/wallet/service";

export const dynamic = "force-dynamic";

export default async function TelegramMiniAppPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tgWebAppStartParam?: string; startapp?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const startParamFromUrl =
    query.tgWebAppStartParam?.trim() || query.startapp?.trim() || undefined;

  const [products, paymentMethods, session] = await Promise.all([
    listProductsWithStock(),
    listEnabledPaymentMethods(),
    getServerSession(),
  ]);

  const walletBalanceCents = session?.user
    ? await getUserWalletBalance(session.user.id)
    : 0;

  const initialUser = session?.user
    ? {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        role: String((session.user as { role?: string }).role ?? "customer"),
        telegramUsername:
          (session.user as { telegramUsername?: string | null })
            .telegramUsername ?? null,
        walletBalanceCents,
      }
    : null;

  return (
    <>
      <Script
        src="https://telegram.org/js/telegram-web-app.js"
        strategy="afterInteractive"
      />
      <TelegramMiniApp
        locale={locale}
        initialProducts={products}
        initialPaymentMethods={paymentMethods}
        initialUser={initialUser}
        isSandbox={getActivePaymentProviderName() === "sandbox"}
        startParamFromUrl={startParamFromUrl}
      />
    </>
  );
}
