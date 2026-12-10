export function formatPriceUsdt(cents: number): string {
  return `${(cents / 100).toFixed(2)} USDT`;
}

export function formatCategoryLabel(
  category: string,
  locale: string
): string {
  const isPt = locale === "pt-BR";
  if (category === "gift_cards") {
    return isPt ? "Cartoes Presente" : "Gift Cards";
  }
  if (category === "software_licenses") {
    return isPt ? "Licencas de Software" : "Software Licenses";
  }
  return isPt ? "Vouchers de Credito" : "Top-Up Vouchers";
}
