import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { AuthClient } from "@/components/AuthClient";
import { getServerSession } from "@/lib/auth";
import { getPublicTelegramBotId } from "@/lib/telegram-auth";

export const dynamic = "force-dynamic";

export default async function AuthPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await getServerSession();
  if (session?.user) {
    redirect(`/${locale}/orders`);
  }

  const t = await getTranslations({ locale, namespace: "auth" });
  const googleEnabled = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
  const telegramBotId = getPublicTelegramBotId();

  return (
    <div className="max-w-md mx-auto px-4 sm:px-6 py-12 space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold text-[var(--ink)]">{t("title")}</h1>
        <p className="text-sm text-[var(--ink-muted)]">{t("subtitle")}</p>
      </div>

      <AuthClient
        googleEnabled={googleEnabled}
        telegramBotId={telegramBotId}
      />
    </div>
  );
}
