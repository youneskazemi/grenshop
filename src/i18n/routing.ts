import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "pt-BR"],
  defaultLocale: "en",
  localeDetection: false,
});

export type AppLocale = (typeof routing.locales)[number];
