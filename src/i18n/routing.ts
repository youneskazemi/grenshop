import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "pt-BR", "vi", "zh", "ru", "ko", "fa", "hi"],
  defaultLocale: "en",
  localeDetection: false,
});

export type AppLocale = (typeof routing.locales)[number];

export interface LocaleMeta {
  code: AppLocale;
  nativeLabel: string;
  shortLabel: string;
  flagEmoji: string;
  tgLangCode: string | undefined;
  dir: "rtl" | "ltr";
}

export const LOCALE_META: ReadonlyArray<LocaleMeta> = [
  {
    code: "vi",
    nativeLabel: "Tiếng Việt",
    shortLabel: "VI",
    flagEmoji: "🇻🇳",
    tgLangCode: "vi",
    dir: "ltr",
  },
  {
    code: "en",
    nativeLabel: "English",
    shortLabel: "EN",
    flagEmoji: "🇬🇧",
    tgLangCode: undefined,
    dir: "ltr",
  },
  {
    code: "zh",
    nativeLabel: "中文",
    shortLabel: "ZH",
    flagEmoji: "🇨🇳",
    tgLangCode: "zh",
    dir: "ltr",
  },
  {
    code: "ru",
    nativeLabel: "Русский",
    shortLabel: "RU",
    flagEmoji: "🇷🇺",
    tgLangCode: "ru",
    dir: "ltr",
  },
  {
    code: "ko",
    nativeLabel: "한국어",
    shortLabel: "KO",
    flagEmoji: "🇰🇷",
    tgLangCode: "ko",
    dir: "ltr",
  },
  {
    code: "fa",
    nativeLabel: "فارسی",
    shortLabel: "FA",
    flagEmoji: "🇮🇷",
    tgLangCode: "fa",
    dir: "rtl",
  },
  {
    code: "hi",
    nativeLabel: "हिन्दी",
    shortLabel: "HI",
    flagEmoji: "🇮🇳",
    tgLangCode: "hi",
    dir: "ltr",
  },
  {
    code: "pt-BR",
    nativeLabel: "Português (Brasil)",
    shortLabel: "PT-BR",
    flagEmoji: "🇧🇷",
    tgLangCode: "pt",
    dir: "ltr",
  },
];

export function isAppLocale(value: unknown): value is AppLocale {
  return (
    typeof value === "string" &&
    (routing.locales as readonly string[]).includes(value)
  );
}

export function normalizeAppLocale(
  raw?: string | null,
  fallback: AppLocale = "en"
): AppLocale {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (isAppLocale(trimmed)) return trimmed;

  const lower = trimmed.toLowerCase();
  if (lower.startsWith("pt")) return "pt-BR";
  if (lower.startsWith("vi")) return "vi";
  if (lower.startsWith("zh")) return "zh";
  if (lower.startsWith("ru")) return "ru";
  if (lower.startsWith("ko")) return "ko";
  if (lower.startsWith("fa") || lower.startsWith("pe")) return "fa";
  if (lower.startsWith("hi")) return "hi";
  if (lower.startsWith("en")) return "en";
  return fallback;
}

export function getLocaleDir(locale: string): "rtl" | "ltr" {
  return locale === "fa" ? "rtl" : "ltr";
}
