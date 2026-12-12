export const MAX_DROP_GALLERY_BYTES = 40 * 1024 * 1024;
export const FREE_DROP_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export function getDropClaimUrl(botHandle: string, id: string) {
  return `https://t.me/${botHandle}?start=drop_${id}`;
}

export function formatDropAnnouncement(markdown: string, claimUrl: string) {
  const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // Match non-nested spans so text and generated Telegram tags never get mixed.
  const spans = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`/g;
  let content = "";
  let cursor = 0;
  for (const match of markdown.matchAll(spans)) {
    content += escape(markdown.slice(cursor, match.index));
    const tag = match[1] !== undefined ? "b" : match[2] !== undefined ? "i" : "code";
    content += `<${tag}>${escape(match[1] ?? match[2] ?? match[3])}</${tag}>`;
    cursor = match.index + match[0].length;
  }
  content += `${escape(markdown.slice(cursor))}\n\n${escape(claimUrl)}`;
  if (content.length > 4096) throw new Error("Shorten the announcement so the formatted text and claim link fit in one Telegram message.");
  return content;
}
