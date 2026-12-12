export const MAX_REQUIRED_CHANNELS = 10;

export interface RequiredChannel {
  handle: string;
  enabled: boolean;
  title?: string;
}

export function normalizeRequiredChannel(input: string): string | null {
  const match = input.trim().match(/^(?:@|https?:\/\/t\.me\/|t\.me\/)([a-z][a-z0-9_]{4,31})\/?$/i);
  return match ? `@${match[1].toLowerCase()}` : null;
}

export interface ChannelPostButton {
  text: string;
  url: string;
}

export type ChannelPostStatus =
  | "draft"
  | "scheduled"
  | "processing"
  | "sent"
  | "failed"
  | "skipped_oos"
  | "cancelled";

export type ChannelPostSource = "manual" | "bulk" | "spotlight";

export type ChannelPostMediaType = "none" | "photo" | "video" | "document";

export interface ChannelDTO {
  id: string;
  name: string;
  chatId: string;
  locale: "en" | "pt-BR";
  timezone: string;
  enabled: boolean;
  slotTimes: string[];
  autoSpotlightEnabled: boolean;
  spotlightIntervalHours: number;
  spotlightCooldownDays: number;
  spotlightFeaturedOnly: boolean;
  lastSpotlightAt: string | null;
  defaultFooterHtml: string | null;
  lastPostedAt: string | null;
  lastError: string | null;
  scheduledCount: number;
  sentCount: number;
  failedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChannelPostDTO {
  id: string;
  channelId: string;
  channelName: string;
  channelChatId: string;
  productId: string | null;
  productTitle: string | null;
  productSlug: string | null;
  source: ChannelPostSource;
  contentHtml: string;
  imageUrl: string | null;
  mediaType: ChannelPostMediaType;
  mediaFilePath: string | null;
  mediaFileName: string | null;
  mediaMimeType: string | null;
  mediaSizeBytes: number | null;
  mediaPreviewUrl: string | null;
  buttons: ChannelPostButton[];
  autoBuyButton: boolean;
  skipIfOutOfStock: boolean;
  disableWebPagePreview: boolean;
  disableNotification: boolean;
  pinMessage: boolean;
  status: ChannelPostStatus;
  scheduledAt: string;
  sentAt: string | null;
  telegramMessageId: number | null;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChannelProductOption {
  id: string;
  slug: string;
  titleEn: string;
  priceCents: number;
  availableStock: number | null;
  featured: boolean;
}

export interface ChannelAutomationStats {
  totalChannels: number;
  enabledChannels: number;
  scheduledPosts: number;
  sentPosts: number;
  failedPosts: number;
  skippedOosPosts: number;
  dueNowPosts: number;
}

export const BULK_IMPORT_LIMIT = 10_000;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_MEDIA_BYTES = 25 * 1024 * 1024;

export const COMMON_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Tehran",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
] as const;
