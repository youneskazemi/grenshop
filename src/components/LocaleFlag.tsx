"use client";

import BR from "country-flag-icons/react/3x2/BR";
import CN from "country-flag-icons/react/3x2/CN";
import GB from "country-flag-icons/react/3x2/GB";
import IN from "country-flag-icons/react/3x2/IN";
import IR from "country-flag-icons/react/3x2/IR";
import KR from "country-flag-icons/react/3x2/KR";
import RU from "country-flag-icons/react/3x2/RU";
import VN from "country-flag-icons/react/3x2/VN";
import type { AppLocale } from "@/i18n/routing";

const FLAG_MAP = {
  vi: VN,
  en: GB,
  zh: CN,
  ru: RU,
  ko: KR,
  fa: IR,
  hi: IN,
  "pt-BR": BR,
} satisfies Record<AppLocale, typeof GB>;

export function LocaleFlag({ locale }: { locale: AppLocale }) {
  const Flag = FLAG_MAP[locale];
  return (
    <Flag
      aria-hidden="true"
      className="w-[18px] h-3 rounded-[2px] shrink-0 object-cover ring-1 ring-white/15"
    />
  );
}
