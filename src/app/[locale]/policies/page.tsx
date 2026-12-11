import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  getPublicTelegramSupportHandle,
  getPublicTelegramSupportUrl,
} from "@/lib/public-links";

export default async function PoliciesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "policies" });
  const supportHandle = getPublicTelegramSupportHandle();
  const supportUrl = getPublicTelegramSupportUrl();

  const sections = [
    { heading: t("deliveryHeading"), body: t("deliveryBody") },
    { heading: t("refundHeading"), body: t("refundBody") },
    { heading: t("privacyHeading"), body: t("privacyBody") },
    { heading: t("termsHeading"), body: t("termsBody") },
  ];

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

      <div className="space-y-4">
        {sections.map((sec) => (
          <section
            key={sec.heading}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-2"
          >
            <h2 className="text-lg font-bold text-[var(--ink)]">
              {sec.heading}
            </h2>
            <p className="text-sm text-[var(--ink-muted)] leading-relaxed max-w-[68ch]">
              {sec.body}
            </p>
          </section>
        ))}

        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-3">
          <h2 className="text-lg font-bold text-[var(--ink)]">
            {t("supportHeading")}
          </h2>
          <p className="text-sm text-[var(--ink-muted)] leading-relaxed max-w-[68ch]">
            {t("supportBody")}
          </p>
          <div>
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-11 px-4 inline-flex items-center rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-semibold transition-colors"
            >
              {t("supportButton", { handle: supportHandle })}
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
