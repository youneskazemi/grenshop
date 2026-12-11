import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { saveChannelMediaBuffer } from "@/lib/telegram/channel-media";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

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
