import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import {
  getPublicTelegramBotUrl,
  getPublicTelegramSupportUrl,
} from "@/lib/public-links";
import { BrandLogo } from "./BrandLogo";

export function SiteFooter() {
  const t = useTranslations("footer");
  const botUrl = getPublicTelegramBotUrl();
  const supportUrl = getPublicTelegramSupportUrl();

  return (
    <footer className="border-t border-[var(--border)] bg-[var(--surface)] mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
        <div className="space-y-2">
          <BrandLogo variant="light-bg" size="sm" />
          <p className="text-sm text-[var(--ink-muted)]">{t("tagline")}</p>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium"
        >
          <Link href="/" className="text-[var(--ink-muted)] hover:text-[var(--ink)]">
            {t("catalog")}
          </Link>
          <Link href="/guide" className="text-[var(--ink-muted)] hover:text-[var(--ink)]">
            {t("guide")}
          </Link>
          <Link href="/orders" className="text-[var(--ink-muted)] hover:text-[var(--ink)]">
            {t("orders")}
          </Link>
          <Link href="/policies" className="text-[var(--ink-muted)] hover:text-[var(--ink)]">
            {t("policies")}
          </Link>
          {botUrl && (
            <a
              href={botUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              {t("telegramBot")}
            </a>
          )}
          <a
            href={supportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            {t("support")}
          </a>
        </nav>
      </div>
    </footer>
  );
}
