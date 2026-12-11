import { getTranslations, setRequestLocale } from "next-intl/server";
import { NetworkIcon } from "@/components/NetworkIcon";
import { Link } from "@/i18n/navigation";
import { listEnabledPaymentMethods } from "@/lib/payments/methods";
import {
  getPublicTelegramBotHandle,
  getPublicTelegramBotUrl,
  getPublicTelegramSupportHandle,
  getPublicTelegramSupportUrl,
} from "@/lib/public-links";

export const dynamic = "force-dynamic";

export default async function GuidePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tSettle, enabledPaymentMethods] = await Promise.all([
    getTranslations({ locale, namespace: "guide" }),
    getTranslations({ locale, namespace: "settlement" }),
    listEnabledPaymentMethods(),
  ]);
  const botHandle = getPublicTelegramBotHandle();
  const botUrl = getPublicTelegramBotUrl();
  const supportHandle = getPublicTelegramSupportHandle();
  const supportUrl = getPublicTelegramSupportUrl();

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--ink)]">
          {t("title")}
        </h1>
        <p className="text-base text-[var(--ink-muted)] max-w-[65ch]">
          {t("subtitle")}
        </p>
      </div>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
        <h2 className="text-lg font-bold text-[var(--ink)]">
          {t("stepsTitle")}
        </h2>
        <div className="space-y-4 text-sm text-[var(--ink-muted)] leading-relaxed max-w-[68ch]">
          <div>
            <h3 className="font-semibold text-[var(--ink)]">{t("step1Title")}</h3>
            <p className="mt-1">{t("step1Body")}</p>
          </div>
          <div>
            <h3 className="font-semibold text-[var(--ink)]">{t("step2Title")}</h3>
            <p className="mt-1">{t("step2Body")}</p>
          </div>
          <div>
            <h3 className="font-semibold text-[var(--ink)]">{t("step3Title")}</h3>
            <p className="mt-1">{t("step3Body")}</p>
          </div>
          <div>
            <h3 className="font-semibold text-[var(--ink)]">{t("step4Title")}</h3>
            <p className="mt-1">{t("step4Body")}</p>
            <div className="mt-2">
              <Link
                href="/wallet"
                className="font-semibold text-[var(--violet-ink)] hover:underline"
              >
                {t("openWalletLink")} →
              </Link>
            </div>
          </div>
          <div>
            <h3 className="font-semibold text-[var(--ink)]">{t("step5Title")}</h3>
            <p className="mt-1">{t("step5Body")}</p>
            <div className="mt-2 flex flex-wrap gap-4">
              {botUrl && botHandle && (
                <a
                  href={botUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[var(--violet-ink)] hover:underline"
                >
                  {t("openBotLink", { handle: botHandle })} →
                </a>
              )}
              <a
                href={supportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--ink)] hover:underline"
              >
                {t("openSupportLink", { handle: supportHandle })} →
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <h2 className="text-lg font-bold text-[var(--ink)]">
          {tSettle("networkTitle")}
        </h2>
        <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--surface-subtle)] text-[var(--ink)]">
              <tr>
                <th className="px-4 py-3 font-semibold">{tSettle("colNetwork")}</th>
                <th className="px-4 py-3 font-semibold">{tSettle("colSpeed")}</th>
                <th className="px-4 py-3 font-semibold">{tSettle("colFees")}</th>
                <th className="px-4 py-3 font-semibold">{tSettle("colNotes")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {enabledPaymentMethods.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-4 text-sm text-[var(--ink-muted)]"
                  >
                    {tSettle("noActiveMethods")}
                  </td>
                </tr>
              ) : (
                enabledPaymentMethods.map((method) => (
                  <tr key={method.id}>
                    <td className="px-4 py-3 font-mono-code font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        <NetworkIcon network={method.network} />
                        <span>{method.label}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-muted)]">
                      {method.speedNote}
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-muted)]">
                      {method.feeNote}
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-muted)]">
                      {method.networkHint || method.network}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
