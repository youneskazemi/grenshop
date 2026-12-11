import QRCode from "qrcode";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { WalletClient } from "@/components/WalletClient";
import { Link } from "@/i18n/navigation";
import { getServerSession } from "@/lib/auth";
import { getActivePaymentProviderName } from "@/lib/payments";
import { listEnabledPaymentMethods } from "@/lib/payments/methods";
import { getUserWalletSummary } from "@/lib/wallet/service";

export const dynamic = "force-dynamic";

export default async function WalletPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "wallet" });
  const session = await getServerSession();

  if (!session?.user) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-16">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
          <h1 className="text-xl font-bold text-[var(--ink)]">
            {t("signInTitle")}
          </h1>
          <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
            {t("signInBody")}
          </p>
          <Link
            href="/auth"
            className="min-h-11 px-5 inline-flex items-center rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-semibold"
          >
            {t("signInAction")}
          </Link>
        </div>
      </div>
    );
  }

  const [summary, paymentMethods] = await Promise.all([
    getUserWalletSummary(session.user.id),
    listEnabledPaymentMethods(),
  ]);
  const latestPending = summary.topups.find(
    (tp) =>
      tp.status === "pending" && tp.expiresAt.getTime() > Date.now()
  );

  const initialActiveInvoice = latestPending
    ? {
        topup: {
          id: latestPending.id,
          referenceNumber: latestPending.referenceNumber,
          amountCents: latestPending.amountCents,
          currency: latestPending.currency,
          network: latestPending.network,
          payAddress: latestPending.payAddress,
          payAmount: latestPending.payAmount,
          status: latestPending.status,
          creditedAt: latestPending.creditedAt?.toISOString() ?? null,
          expiresAt: latestPending.expiresAt.toISOString(),
          createdAt: latestPending.createdAt.toISOString(),
        },
        qrSvg: await QRCode.toString(latestPending.payAddress, {
          type: "svg",
          margin: 1,
          color: { dark: "#111827", light: "#FFFFFF" },
        }),
      }
    : null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--ink)]">
          {t("title")}
        </h1>
        <p className="text-sm sm:text-base text-[var(--ink-muted)]">
          {t("subtitle")}
        </p>
      </div>

      <WalletClient
        initialBalanceCents={summary.balanceCents}
        initialTransactions={summary.transactions.map((tx) => ({
          id: tx.id,
          type: tx.type,
          amountCents: tx.amountCents,
          balanceAfterCents: tx.balanceAfterCents,
          orderId: tx.orderId,
          topupId: tx.topupId,
          note: tx.note,
          createdAt: tx.createdAt.toISOString(),
        }))}
        initialTopups={summary.topups.map((tp) => ({
          id: tp.id,
          referenceNumber: tp.referenceNumber,
          amountCents: tp.amountCents,
          currency: tp.currency,
          network: tp.network,
          payAddress: tp.payAddress,
          payAmount: tp.payAmount,
          status: tp.status,
          creditedAt: tp.creditedAt?.toISOString() ?? null,
          expiresAt: tp.expiresAt.toISOString(),
          createdAt: tp.createdAt.toISOString(),
        }))}
        initialActiveInvoice={initialActiveInvoice}
        paymentMethods={paymentMethods}
        isSandbox={getActivePaymentProviderName() === "sandbox"}
      />
    </div>
  );
}
