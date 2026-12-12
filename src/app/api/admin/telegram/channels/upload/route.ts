import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { deleteChannelMediaIfUnused, isValidSafeMediaFilename, saveChannelMediaBuffer } from "@/lib/telegram/channel-media";

export const dynamic = "force-dynamic";

async function requireUploadAdmin() {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

export async function POST(request: NextRequest) {
  const denied = await requireUploadAdmin();
  if (denied) return denied;

  try {
    const formData = await request.formData();
    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { error: "Missing uploaded file field" },
        { status: 400 }
      );
    }

    const rawReqType = String(formData.get("mediaType") ?? "auto");
    const requestedType =
      rawReqType === "photo" ||
      rawReqType === "video" ||
      rawReqType === "document"
        ? rawReqType
        : "auto";

    const arrayBuffer = await fileEntry.arrayBuffer();
    const saved = await saveChannelMediaBuffer({
      buffer: Buffer.from(arrayBuffer),
      originalName: fileEntry.name || "attachment",
      mimeType: fileEntry.type || undefined,
      requestedType,
    });

    return NextResponse.json({ ok: true, ...saved });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to upload media";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const denied = await requireUploadAdmin();
  if (denied) return denied;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Send the upload identifier as JSON." }, { status: 415 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.filePath !== "string" || !isValidSafeMediaFilename(body.filePath)) {
    return NextResponse.json({ error: "Invalid upload identifier." }, { status: 400 });
  }
  await deleteChannelMediaIfUnused(body.filePath);
  return new NextResponse(null, { status: 204 });
}
