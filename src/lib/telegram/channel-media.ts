import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { telegramChannelPosts, telegramFreeDrops } from "@/db/schema";
import {
  type ChannelPostMediaType,
  MAX_MEDIA_BYTES,
  MAX_PHOTO_BYTES,
} from "@/lib/telegram/channel-types";

const MEDIA_DIR = process.env.TELEGRAM_MEDIA_DIR?.trim() || path.join(process.cwd(), "data", "channel-media");
const SAFE_FILENAME_RE = /^[0-9a-f-]{36}\.[a-z0-9]{1,8}$/i;

const PHOTO_EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

const VIDEO_EXT_MIME: Record<string, string> = {
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
};

const DOC_EXT_MIME: Record<string, string> = {
  pdf: "application/pdf",
  zip: "application/zip",
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  md: "text/markdown",
};

const ALL_EXT_MIME: Record<string, string> = {
  ...PHOTO_EXT_MIME,
  ...VIDEO_EXT_MIME,
  ...DOC_EXT_MIME,
};

export function isValidSafeMediaFilename(filename: string): boolean {
  return SAFE_FILENAME_RE.test(filename);
}

export function getChannelMediaPreviewUrl(
  filename: string | null | undefined
): string | null {
  if (!filename || !isValidSafeMediaFilename(filename)) {
    return null;
  }
  return `/api/admin/telegram/channels/media/${filename}`;
}

export function inferMediaTypeFromUrlOrExt(urlOrName: string): Exclude<ChannelPostMediaType, "none"> {
  const clean = urlOrName.split(/[?#]/)[0]?.toLowerCase() ?? "";
  const ext = clean.split(".").pop() ?? "";
  if (VIDEO_EXT_MIME[ext]) return "video";
  if (DOC_EXT_MIME[ext]) return "document";
  return "photo";
}

function resolveMediaMeta(params: {
  originalName: string;
  mimeType?: string;
  requestedType?: "auto" | "photo" | "video" | "document";
}): {
  ext: string;
  mediaType: Exclude<ChannelPostMediaType, "none">;
  mimeType: string;
  maxBytes: number;
} {
  const baseName = path.basename(params.originalName || "file");
  const rawExt = baseName.includes(".")
    ? baseName.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "")
    : "";

  const reqType = params.requestedType ?? "auto";
  const cleanedMime = (params.mimeType ?? "").split(";")[0].trim().toLowerCase();

  let mediaType: Exclude<ChannelPostMediaType, "none"> | null = null;
  let ext = rawExt;

  if (reqType === "document") {
    if (!ext || !ALL_EXT_MIME[ext]) {
      throw new Error(
        "Unsupported document extension. Allowed: pdf, zip, txt, csv, json, docx, xlsx, md, or media formats."
      );
    }
    mediaType = "document";
  } else if (reqType === "photo" || (reqType === "auto" && PHOTO_EXT_MIME[ext])) {
    if (!PHOTO_EXT_MIME[ext]) {
      throw new Error("Unsupported photo format. Allowed: jpg, jpeg, png, webp, gif.");
    }
    mediaType = "photo";
  } else if (reqType === "video" || (reqType === "auto" && VIDEO_EXT_MIME[ext])) {
    if (!VIDEO_EXT_MIME[ext]) {
      throw new Error("Unsupported video format. Allowed: mp4, mov, webm.");
    }
    mediaType = "video";
  } else if (reqType === "auto" && DOC_EXT_MIME[ext]) {
    mediaType = "document";
  } else if (reqType === "auto" && cleanedMime.startsWith("image/")) {
    const inferred = cleanedMime.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
    if (PHOTO_EXT_MIME[inferred]) {
      ext = inferred;
      mediaType = "photo";
    }
  } else if (reqType === "auto" && cleanedMime.startsWith("video/")) {
    const inferred = cleanedMime === "video/quicktime" ? "mov" : cleanedMime.split("/")[1] ?? "mp4";
    if (VIDEO_EXT_MIME[inferred]) {
      ext = inferred;
      mediaType = "video";
    }
  }

  if (!mediaType || !ext) {
    throw new Error(
      "Unsupported file format. Allowed photos (jpg/png/webp/gif), videos (mp4/mov/webm), and files (pdf/zip/txt/csv/json/docx/xlsx/md)."
    );
  }

  const mimeType =
    ALL_EXT_MIME[ext] ??
    (cleanedMime || "application/octet-stream");
  const maxBytes = mediaType === "photo" ? MAX_PHOTO_BYTES : MAX_MEDIA_BYTES;

  return { ext, mediaType, mimeType, maxBytes };
}

export async function saveChannelMediaBuffer(params: {
  buffer: Buffer;
  originalName: string;
  mimeType?: string;
  requestedType?: "auto" | "photo" | "video" | "document";
}): Promise<{
  mediaType: Exclude<ChannelPostMediaType, "none">;
  mediaFilePath: string;
  mediaFileName: string;
  mediaMimeType: string;
  mediaSizeBytes: number;
  previewUrl: string;
}> {
  if (!params.buffer || params.buffer.length === 0) {
    throw new Error("Uploaded file is empty");
  }

  const meta = resolveMediaMeta({
    originalName: params.originalName,
    mimeType: params.mimeType,
    requestedType: params.requestedType,
  });

  if (params.buffer.length > meta.maxBytes) {
    const maxMb = Math.round(meta.maxBytes / (1024 * 1024));
    throw new Error(`File exceeds maximum size of ${maxMb} MB for ${meta.mediaType}`);
  }

  await fs.mkdir(MEDIA_DIR, { recursive: true });
  const storedName = `${crypto.randomUUID()}.${meta.ext}`;
  const fullPath = path.join(MEDIA_DIR, storedName);
  await fs.writeFile(fullPath, params.buffer);

  const safeDisplayName = path.basename(params.originalName || storedName).slice(0, 120);

  return {
    mediaType: meta.mediaType,
    mediaFilePath: storedName,
    mediaFileName: safeDisplayName,
    mediaMimeType: meta.mimeType,
    mediaSizeBytes: params.buffer.length,
    previewUrl: `/api/admin/telegram/channels/media/${storedName}`,
  };
}

export async function readChannelMediaFile(filename: string): Promise<{
  buffer: Buffer;
  mimeType: string;
} | null> {
  if (!isValidSafeMediaFilename(filename)) {
    return null;
  }

  const fullPath = path.join(MEDIA_DIR, filename);
  try {
    const buffer = await fs.readFile(fullPath);
    const ext = filename.split(".").pop()?.toLowerCase() ?? "";
    return {
      buffer,
      mimeType: ALL_EXT_MIME[ext] ?? "application/octet-stream",
    };
  } catch {
    return null;
  }
}

export async function deleteChannelMediaIfUnused(
  filename: string | null | undefined
): Promise<void> {
  if (!filename || !isValidSafeMediaFilename(filename)) {
    return;
  }

  const [refCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(telegramChannelPosts)
    .where(eq(telegramChannelPosts.mediaFilePath, filename));

  if ((refCount?.count ?? 0) > 0) {
    return;
  }

  const [dropRef] = await db.select({ id: telegramFreeDrops.id }).from(telegramFreeDrops)
    .where(sql`${telegramFreeDrops.filePath} = ${filename} OR ${telegramFreeDrops.galleryMedia} @> ${JSON.stringify([{ filePath: filename }])}::jsonb`)
    .limit(1);
  if (dropRef) return;

  const fullPath = path.join(MEDIA_DIR, filename);
  await fs.unlink(fullPath).catch(() => null);
}
