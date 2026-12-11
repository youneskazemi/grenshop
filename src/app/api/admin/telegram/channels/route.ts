import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/auth";
import { getPublicTelegramBotHandle } from "@/lib/public-links";
import {
  bulkDeleteChannelPosts,
  bulkImportChannelPosts,
  createChannel,
  createChannelPost,
  deleteChannel,
  deleteChannelPost,
  getChannelAutomationStats,
  listChannelPosts,
  listChannelProductOptions,
  listChannelsWithCounts,
  postSpotlightNow,
  processDueChannelPosts,
  retryFailedChannelPosts,
  sendChannelPostNow,
  sendChannelTestPost,
  updateChannel,
  updateChannelPost,
} from "@/lib/telegram/channel-scheduler";
import type { ChannelPostStatus } from "@/lib/telegram/channel-types";
import {
  getPublicAppUrl,
  isTelegramBotConfigured,
} from "@/lib/telegram/notify";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

const ButtonSchema = z.object({
  text: z.string().trim().min(1).max(64),
  url: z.string().trim().url().max(500),
});

const ChannelActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_channel"),
    name: z.string().trim().min(1).max(80),
    chatId: z.string().trim().min(2).max(120),
    locale: z.enum(["en", "pt-BR"]),
    timezone: z.string().trim().min(1).max(80),
    enabled: z.boolean(),
    slotTimes: z.union([z.array(z.string()), z.string()]),
    autoSpotlightEnabled: z.boolean(),
    spotlightIntervalHours: z.number().int().min(1).max(168),
    spotlightCooldownDays: z.number().int().min(1).max(90),
    spotlightFeaturedOnly: z.boolean(),
    defaultFooterHtml: z.string().max(600).optional().nullable(),
  }),
  z.object({
    action: z.literal("update_channel"),
    id: z.string().trim().min(1),
    name: z.string().trim().min(1).max(80).optional(),
    chatId: z.string().trim().min(2).max(120).optional(),
    locale: z.enum(["en", "pt-BR"]).optional(),
    timezone: z.string().trim().min(1).max(80).optional(),
    enabled: z.boolean().optional(),
    slotTimes: z.union([z.array(z.string()), z.string()]).optional(),
    autoSpotlightEnabled: z.boolean().optional(),
    spotlightIntervalHours: z.number().int().min(1).max(168).optional(),
    spotlightCooldownDays: z.number().int().min(1).max(90).optional(),
    spotlightFeaturedOnly: z.boolean().optional(),
    defaultFooterHtml: z.string().max(600).optional().nullable(),
  }),
  z.object({
    action: z.literal("delete_channel"),
    id: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("test_channel"),
    id: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("create_post"),
    channelId: z.string().trim().min(1),
    productId: z.string().trim().optional().nullable(),
    contentHtml: z.string().trim().min(1).max(4000),
    imageUrl: z.string().trim().max(500).optional().nullable(),
    mediaType: z.enum(["none", "photo", "video", "document"]).optional(),
    mediaFilePath: z.string().trim().max(200).optional().nullable(),
    mediaFileName: z.string().trim().max(200).optional().nullable(),
    mediaMimeType: z.string().trim().max(120).optional().nullable(),
    mediaSizeBytes: z.number().int().min(0).max(50_000_000).optional().nullable(),
    buttons: z.array(ButtonSchema).max(4).optional(),
    autoBuyButton: z.boolean().optional(),
    skipIfOutOfStock: z.boolean().optional(),
    disableWebPagePreview: z.boolean().optional(),
    disableNotification: z.boolean().optional(),
    pinMessage: z.boolean().optional(),
    scheduleMode: z.enum(["exact", "next_slot", "draft"]),
    scheduledAt: z.string().optional().nullable(),
  }),
  z.object({
    action: z.literal("bulk_import"),
    channelId: z.string().trim().min(1),
    format: z.enum(["auto", "json", "csv", "lines"]).optional(),
    rawText: z.string().min(1).max(12_000_000),
    scheduleStrategy: z.enum(["channel_slots", "interval_minutes"]),
    intervalMinutes: z.number().int().min(1).max(43_200).optional(),
    startAt: z.string().optional().nullable(),
    shuffle: z.boolean().optional(),
    defaultProductId: z.string().trim().optional().nullable(),
    mediaType: z.enum(["none", "photo", "video", "document"]).optional(),
    mediaFilePath: z.string().trim().max(200).optional().nullable(),
    mediaFileName: z.string().trim().max(200).optional().nullable(),
    mediaMimeType: z.string().trim().max(120).optional().nullable(),
    mediaSizeBytes: z.number().int().min(0).max(50_000_000).optional().nullable(),
    defaultImageUrl: z.string().trim().max(500).optional().nullable(),
    autoBuyButton: z.boolean().optional(),
    skipIfOutOfStock: z.boolean().optional(),
    disableWebPagePreview: z.boolean().optional(),
    disableNotification: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("update_post"),
    id: z.string().trim().min(1),
    contentHtml: z.string().trim().min(1).max(4000).optional(),
    imageUrl: z.string().trim().max(500).optional().nullable(),
    mediaType: z.enum(["none", "photo", "video", "document"]).optional(),
    mediaFilePath: z.string().trim().max(200).optional().nullable(),
    mediaFileName: z.string().trim().max(200).optional().nullable(),
    mediaMimeType: z.string().trim().max(120).optional().nullable(),
    mediaSizeBytes: z.number().int().min(0).max(50_000_000).optional().nullable(),
    productId: z.string().trim().optional().nullable(),
    buttons: z.array(ButtonSchema).max(4).optional(),
    autoBuyButton: z.boolean().optional(),
    skipIfOutOfStock: z.boolean().optional(),
    disableWebPagePreview: z.boolean().optional(),
    disableNotification: z.boolean().optional(),
    pinMessage: z.boolean().optional(),
    status: z
      .enum(["draft", "scheduled", "sent", "failed", "skipped_oos", "cancelled"])
      .optional(),
    scheduledAt: z.string().optional(),
  }),
  z.object({
    action: z.literal("delete_post"),
    id: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("bulk_delete_posts"),
    channelId: z.string().trim().optional(),
    status: z
      .enum(["draft", "scheduled", "sent", "failed", "skipped_oos", "cancelled"])
      .optional(),
  }),
  z.object({
    action: z.literal("retry_failed"),
    channelId: z.string().trim().optional(),
  }),
  z.object({
    action: z.literal("send_post_now"),
    id: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("post_spotlight_now"),
    channelId: z.string().trim().min(1),
    productId: z.string().trim().optional().nullable(),
  }),
  z.object({
    action: z.literal("run_scheduler_now"),
  }),
]);

function parseIsoDateOrNull(val?: string | null): Date | null {
  if (!val?.trim()) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function GET(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const url = new URL(request.url);
  const channelId = url.searchParams.get("channelId") ?? "all";
  const statusParam = (url.searchParams.get("status") ?? "all") as
    | ChannelPostStatus
    | "all";
  const search = url.searchParams.get("search") ?? "";
  const page = Number(url.searchParams.get("page") ?? "1") || 1;
  const pageSize = Number(url.searchParams.get("pageSize") ?? "25") || 25;

  const [channels, postsRes, stats, productOptions] = await Promise.all([
    listChannelsWithCounts(),
    listChannelPosts({ channelId, status: statusParam, search, page, pageSize }),
    getChannelAutomationStats(),
    listChannelProductOptions(),
  ]);

  return NextResponse.json({
    configured: isTelegramBotConfigured(),
    botHandle: getPublicTelegramBotHandle(),
    appUrl: getPublicAppUrl(),
    channels,
    posts: postsRes.posts,
    pagination: {
      total: postsRes.total,
      page: postsRes.page,
      pageSize: postsRes.pageSize,
    },
    stats,
    products: productOptions,
  });
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = await request.json();
    const parsed = ChannelActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid channel request payload",
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    switch (input.action) {
      case "create_channel": {
        const channel = await createChannel(input);
        return NextResponse.json({ ok: true, channel });
      }
      case "update_channel": {
        const channel = await updateChannel(input.id, input);
        return NextResponse.json({ ok: true, channel });
      }
      case "delete_channel": {
        const deleted = await deleteChannel(input.id);
        return NextResponse.json({ ok: deleted });
      }
      case "test_channel": {
        if (!isTelegramBotConfigured()) {
          return NextResponse.json(
            { error: "TELEGRAM_BOT_TOKEN is not configured" },
            { status: 400 }
          );
        }
        const res = await sendChannelTestPost(input.id);
        if (!res.ok) {
          return NextResponse.json(
            { error: res.error ?? "Channel test post failed" },
            { status: 400 }
          );
        }
        return NextResponse.json(res);
      }
      case "create_post": {
        const scheduledAt = parseIsoDateOrNull(input.scheduledAt);
        const post = await createChannelPost({
          ...input,
          scheduledAt,
        });
        return NextResponse.json({ ok: true, post });
      }
      case "bulk_import": {
        const startAt = parseIsoDateOrNull(input.startAt);
        const result = await bulkImportChannelPosts({
          ...input,
          startAt,
        });
        return NextResponse.json({ ok: true, ...result });
      }
      case "update_post": {
        const scheduledAt = parseIsoDateOrNull(input.scheduledAt) ?? undefined;
        const post = await updateChannelPost(input.id, {
          ...input,
          scheduledAt,
        });
        return NextResponse.json({ ok: true, post });
      }
      case "delete_post": {
        const deleted = await deleteChannelPost(input.id);
        return NextResponse.json({ ok: deleted });
      }
      case "bulk_delete_posts": {
        const deletedCount = await bulkDeleteChannelPosts({
          channelId: input.channelId,
          status: input.status,
        });
        return NextResponse.json({ ok: true, deletedCount });
      }
      case "retry_failed": {
        const retriedCount = await retryFailedChannelPosts(input.channelId);
        return NextResponse.json({ ok: true, retriedCount });
      }
      case "send_post_now": {
        if (!isTelegramBotConfigured()) {
          return NextResponse.json(
            { error: "TELEGRAM_BOT_TOKEN is not configured" },
            { status: 400 }
          );
        }
        const result = await sendChannelPostNow(input.id);
        if (result.outcome === "failed") {
          return NextResponse.json(
            { error: result.error ?? "Failed to publish post" },
            { status: 400 }
          );
        }
        return NextResponse.json({ ok: true, ...result });
      }
      case "post_spotlight_now": {
        if (!isTelegramBotConfigured()) {
          return NextResponse.json(
            { error: "TELEGRAM_BOT_TOKEN is not configured" },
            { status: 400 }
          );
        }
        const result = await postSpotlightNow(input.channelId, {
          productId: input.productId,
        });
        if (result.outcome === "failed") {
          return NextResponse.json(
            { error: result.error ?? "Spotlight delivery failed" },
            { status: 400 }
          );
        }
        return NextResponse.json({ ok: true, ...result });
      }
      case "run_scheduler_now": {
        if (!isTelegramBotConfigured()) {
          return NextResponse.json(
            { error: "TELEGRAM_BOT_TOKEN is not configured" },
            { status: 400 }
          );
        }
        const summary = await processDueChannelPosts({ limit: 15 });
        return NextResponse.json({ ok: true, ...summary });
      }
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Channel operation failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
