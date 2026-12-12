export type DropVideoMetadata = { width: number; height: number; duration?: number };

export const MAX_DROP_GALLERY_BYTES = 40 * 1024 * 1024;
export const MAX_DROP_CAPTION_LENGTH = 1024;
export const MAX_DROP_CLAIM_WINDOW_MINUTES = 30 * 24 * 60;
const deadlineLabel = "Claim deadline: ";

export function getDropChannelMessageIds(drop: {
  publishedMessageIds?: number[] | null;
  announcementMessageId: number | null;
  gallerySent: boolean;
  status: string;
}) {
  if (drop.publishedMessageIds?.length) return drop.publishedMessageIds;
  if (!drop.gallerySent && drop.announcementMessageId) return [drop.announcementMessageId];
  if (drop.status === "draft" && !drop.gallerySent) return [];
  return null;
}

function formatDropDeadline(expiresAt: Date) {
  const timestamp = Math.floor(expiresAt.getTime() / 1000);
  const fallback = expiresAt.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  return `\n\n${deadlineLabel}<tg-time unix="${timestamp}" format="r">${fallback}</tg-time>`;
}
export const FREE_DROP_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export function getDropClaimUrl(botHandle: string, id: string) {
  return `https://t.me/${botHandle}?start=drop_${id}`;
}

export function* getDropAnnouncementParts(markdown: string) {
  const spans = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`|__([^\n]+?)__|~~([^\n]+?)~~/g;
  const tags = ["b", "i", "code", "u", "s"] as const;
  let cursor = 0;
  for (const match of markdown.matchAll(spans)) {
    yield { text: markdown.slice(cursor, match.index), tag: null };
    const style = match.slice(1).findIndex((value) => value !== undefined);
    yield { text: match[style + 1], tag: tags[style] };
    cursor = match.index + match[0].length;
  }
  yield { text: markdown.slice(cursor), tag: null };
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function formatDropText(markdown: string) {
  let content = "";
  for (const { text, tag } of getDropAnnouncementParts(markdown)) {
    content += tag ? `<${tag}>${escape(text)}</${tag}>` : escape(text);
  }
  return content;
}

export function formatDropAnnouncement(markdown: string, claimUrl: string, expiresAt?: Date | null) {
  const deadline = expiresAt ? formatDropDeadline(expiresAt) : "";
  const content = `${formatDropText(markdown)}${deadline}\n\n${escape(claimUrl)}`;
  if (content.length > 4096) throw new Error("Shorten the announcement so the formatted text and claim link fit in one Telegram message.");
  return content;
}

export function getDropCaptionLength(markdown: string, claimText: string, timed = false) {
  let length = 2 + claimText.length;
  if (timed) length += 2 + deadlineLabel.length + "0000-00-00 00:00 UTC".length;
  for (const { text } of getDropAnnouncementParts(markdown)) length += text.length;
  return length;
}

export function formatDropCaption(markdown: string, claimUrl: string, albumLinkLabel?: string, expiresAt?: Date | null) {
  if (getDropCaptionLength(markdown, albumLinkLabel ?? claimUrl, Boolean(expiresAt)) > MAX_DROP_CAPTION_LENGTH) {
    throw new Error("Shorten the announcement so the caption, claim link, and any deadline fit within 1,024 characters.");
  }
  const claimLink = albumLinkLabel === undefined
    ? escape(claimUrl)
    : `<a href="${escape(claimUrl).replace(/"/g, "&quot;")}">${escape(albumLinkLabel)}</a>`;
  const deadline = expiresAt ? formatDropDeadline(expiresAt) : "";
  return `${formatDropText(markdown)}${deadline}\n\n${claimLink}`;
}
