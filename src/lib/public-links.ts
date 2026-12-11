export function getPublicTelegramSupportHandle(): string {
  const raw =
    process.env.NEXT_PUBLIC_TELEGRAM_SUPPORT_USERNAME?.trim().replace(
      /^@/,
      ""
    ) || "GrenShopSupport";
  return raw;
}

export function getPublicTelegramSupportUrl(): string {
  return `https://t.me/${getPublicTelegramSupportHandle()}`;
}

export function getPublicTelegramBotHandle(): string {
  const raw =
    process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "") ||
    "grenshopify_bot";
  return raw;
}

export function getPublicTelegramBotUrl(): string {
  return `https://t.me/${getPublicTelegramBotHandle()}`;
}
