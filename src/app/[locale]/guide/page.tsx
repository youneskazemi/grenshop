import { getTranslations, setRequestLocale } from "next-intl/server";

export default async function GuidePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "guide" });
  const tSettle = await getTranslations({ locale, namespace: "settlement" });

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
              <tr>
                <td className="px-4 py-3 font-mono-code font-semibold">BEP20</td>
                <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("bep20Speed")}</td>
                <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("bep20Fees")}</td>
                <td className="px-4 py-3 text-[var(--ink-muted)]">BNB Smart Chain</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono-code font-semibold">TRC20</td>
                <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("trc20Speed")}</td>
                <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("trc20Fees")}</td>
                <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("trc20Notes")}</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono-code font-semibold">ERC20</td>
                <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("erc20Speed")}</td>
                <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("erc20Fees")}</td>
                <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("erc20Notes")}</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono-code font-semibold">Polygon</td>
                <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("polygonSpeed")}</td>
                <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("polygonFees")}</td>
                <td className="px-4 py-3 text-[var(--ink-muted)]">{tSettle("polygonNotes")}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
