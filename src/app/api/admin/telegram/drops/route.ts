import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { telegramChannels, telegramFreeDrops } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import { getPublicTelegramBotHandle } from "@/lib/public-links";
import { callTelegramApi, tgGetChat, tgGetMe, tgSendMediaBuffer, tgSendMediaGroupBuffer, tgSendMessage } from "@/lib/telegram/api";
import { isValidSafeMediaFilename, readChannelMediaFile } from "@/lib/telegram/channel-media";
import { MAX_MEDIA_BYTES } from "@/lib/telegram/channel-types";
import { formatDropAnnouncement, getDropClaimUrl, MAX_DROP_GALLERY_BYTES } from "@/lib/telegram/free-drop-types";
import { redactTelegramToken } from "@/lib/telegram/notify";

async function requireAdmin() {
  const session = await getServerSession();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

const FileFields = z.object({
  filePath: z.string().refine(isValidSafeMediaFilename),
  fileName: z.string().trim().min(1).max(120),
  fileSizeBytes: z.number().int().positive().max(MAX_MEDIA_BYTES),
});
const DropFields = FileFields.extend({
  title: z.string().trim().min(1).max(150),
  preview: z.string().trim().min(1).max(600),
  announcement: z.string().trim().min(1).max(3500),
  claimButtonText: z.string().trim().min(1).max(64),
  channelId: z.string().uuid(),
  galleryMedia: z.array(FileFields.extend({ mediaType: z.enum(["photo", "video"]) })).max(10),
});
const Action = z.discriminatedUnion("action", [
  DropFields.extend({ action: z.literal("create") }),
  DropFields.extend({ action: z.literal("update"), id: z.string().uuid() }),
  z.object({ action: z.literal("publish"), id: z.string().uuid() }),
  z.object({ action: z.literal("pause"), id: z.string().uuid(), paused: z.boolean() }),
  z.object({ action: z.literal("delete"), id: z.string().uuid() }),
]);

async function readUpload(file: z.infer<typeof FileFields>, type: "document" | "photo" | "video") {
  const ext = file.filePath.split(".").pop()!.toLowerCase();
  const allowed = type === "photo" ? ["jpg", "jpeg", "png", "webp", "gif"]
    : type === "video" ? ["mp4", "mov", "webm"] : ["pdf", "zip", "txt", "csv", "json", "docx", "xlsx", "md"];
  if (!allowed.includes(ext)) throw new Error(`Unsupported ${type} format: ${file.fileName}`);
  const saved = await readChannelMediaFile(file.filePath);
  if (!saved || saved.buffer.length !== file.fileSizeBytes) throw new Error(`Upload ${file.fileName} again. The saved file is missing or has changed.`);
  return saved;
}

async function getDropChannel(chatId: string) {
  const [chat, bot] = await Promise.all([tgGetChat(chatId), tgGetMe()]);
  if (!chat.ok || chat.result?.type !== "channel" || !chat.result.username || !bot.ok || !bot.result?.id) {
    throw new Error("Connect a public Telegram channel and make sure the bot is running.");
  }
  const membership = await callTelegramApi<{ status: string; can_post_messages?: boolean }>(
    "getChatMember", { chat_id: chat.result.id, user_id: bot.result.id }
  );
  if (membership.result?.status !== "creator" && !(membership.result?.status === "administrator" && membership.result.can_post_messages)) {
    throw new Error("Make the bot an admin with permission to post in the selected channel.");
  }
  return chat.result;
}

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const [drops, channels] = await Promise.all([
    db.select().from(telegramFreeDrops).orderBy(desc(telegramFreeDrops.updatedAt)),
    db.select({ id: telegramChannels.id, name: telegramChannels.name }).from(telegramChannels).where(eq(telegramChannels.enabled, true)),
  ]);
  return NextResponse.json({ drops, channels, botHandle: getPublicTelegramBotHandle() });
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Send drop settings as JSON." }, { status: 415 });
  }
  const parsed = Action.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the required fields and file limits.", details: parsed.error.flatten() }, { status: 400 });
  const data = parsed.data;

  try {
    if (data.action === "create" || data.action === "update") {
      const { action, ...fields } = data;
      if (fields.galleryMedia.reduce((total, item) => total + item.fileSizeBytes, 0) > MAX_DROP_GALLERY_BYTES) {
        throw new Error("The announcement gallery can be up to 40 MB in total.");
      }
      const download = await readUpload(fields, "document");
      const galleryMedia = [];
      for (const media of fields.galleryMedia) {
        const file = await readUpload(media, media.mediaType);
        galleryMedia.push({ ...media, fileMimeType: file.mimeType });
      }
      const [channel] = await db.select().from(telegramChannels)
        .where(and(eq(telegramChannels.id, fields.channelId), eq(telegramChannels.enabled, true))).limit(1);
      if (!channel) throw new Error("Choose an active Telegram channel.");
      const target = await getDropChannel(channel.chatId);
      const id = action === "update" ? data.id : crypto.randomUUID();
      formatDropAnnouncement(fields.announcement, getDropClaimUrl(getPublicTelegramBotHandle(), id));
      const values = {
        ...fields, galleryMedia, fileMimeType: download.mimeType, gallerySent: false,
        channelChatId: String(target.id), channelTitle: target.title || channel.name,
        channelUsername: target.username!, updatedAt: new Date(),
      };
      if (action === "create") {
        const [drop] = await db.insert(telegramFreeDrops).values({ ...values, id }).returning();
        return NextResponse.json({ drop });
      }
      const [drop] = await db.update(telegramFreeDrops).set(values).where(and(
        eq(telegramFreeDrops.id, id), eq(telegramFreeDrops.status, "draft"), eq(telegramFreeDrops.gallerySent, false)
      )).returning();
      if (!drop) return NextResponse.json({ error: "Only drafts that haven’t sent media can be edited." }, { status: 409 });
      return NextResponse.json({ drop });
    }

    if (data.action === "delete") {
      const [drop] = await db.delete(telegramFreeDrops).where(and(eq(telegramFreeDrops.id, data.id), eq(telegramFreeDrops.status, "draft"), eq(telegramFreeDrops.gallerySent, false))).returning({ id: telegramFreeDrops.id });
      if (!drop) return NextResponse.json({ error: "Only drafts that haven’t sent media can be deleted." }, { status: 409 });
      return NextResponse.json({ ok: true });
    }

    if (data.action === "pause") {
      const [drop] = await db.update(telegramFreeDrops).set({ status: data.paused ? "paused" : "published", updatedAt: new Date() })
        .where(and(eq(telegramFreeDrops.id, data.id), eq(telegramFreeDrops.status, data.paused ? "published" : "paused"))).returning();
      if (!drop) return NextResponse.json({ error: "Drop status changed. Refresh and try again." }, { status: 409 });
      return NextResponse.json({ drop });
    }

    const [claimed] = await db.update(telegramFreeDrops).set({ status: "publishing", updatedAt: new Date() })
      .where(and(eq(telegramFreeDrops.id, data.id), eq(telegramFreeDrops.status, "draft"))).returning();
    if (!claimed) return NextResponse.json({ error: "Only a draft drop can be published." }, { status: 409 });
    let announcementSent = false;
    try {
      const [enabledChannel] = await db.select({ id: telegramChannels.id }).from(telegramChannels)
        .where(and(eq(telegramChannels.id, claimed.channelId), eq(telegramChannels.enabled, true))).limit(1);
      if (!enabledChannel) throw new Error("Enable the selected Telegram channel before publishing.");
      const [, channel] = await Promise.all([readUpload(claimed, "document"), getDropChannel(claimed.channelChatId)]);
      const claimUrl = getDropClaimUrl(getPublicTelegramBotHandle(), claimed.id);
      const content = formatDropAnnouncement(claimed.announcement, claimUrl);
      if (!claimed.gallerySent && claimed.galleryMedia.length) {
        const media = await Promise.all(claimed.galleryMedia.map(async (item) => {
          const file = await readUpload(item, item.mediaType);
          return { mediaType: item.mediaType, buffer: file.buffer, filename: item.fileName, mimeType: file.mimeType };
        }));
        const result = media.length === 1
          ? await tgSendMediaBuffer(claimed.channelChatId, media[0].mediaType, media[0].buffer, media[0].filename, media[0].mimeType)
          : await tgSendMediaGroupBuffer(claimed.channelChatId, media);
        if (!result.ok) throw new Error(result.error || "Telegram could not send the announcement media.");
        await db.update(telegramFreeDrops).set({ gallerySent: true, updatedAt: new Date() }).where(eq(telegramFreeDrops.id, claimed.id));
      }
      const sent = await tgSendMessage(claimed.channelChatId, content, {
        reply_markup: { inline_keyboard: [[{ text: claimed.claimButtonText, url: claimUrl }]] },
      });
      if (!sent.ok) throw new Error(sent.error || "Telegram could not publish the announcement.");
      announcementSent = true;
      const [drop] = await db.update(telegramFreeDrops).set({
        status: "published", announcementMessageId: sent.result?.message_id,
        channelUsername: channel.username, channelTitle: channel.title || claimed.channelTitle, updatedAt: new Date(),
      }).where(eq(telegramFreeDrops.id, claimed.id)).returning();
      return NextResponse.json({ drop });
    } catch (error) {
      if (!announcementSent) await db.update(telegramFreeDrops).set({ status: "draft", updatedAt: new Date() }).where(eq(telegramFreeDrops.id, claimed.id));
      throw error;
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? redactTelegramToken(error.message) : "Free Drop action failed." }, { status: 400 });
  }
}
