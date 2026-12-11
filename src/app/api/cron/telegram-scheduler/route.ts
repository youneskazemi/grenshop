import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { processDueChannelPosts } from "@/lib/telegram/channel-scheduler";

export const dynamic = "force-dynamic";

function verifyCronSecret(request: NextRequest): {
  configured: boolean;
  authorized: boolean;
} {
  const expected =
    process.env.CRON_SECRET?.trim() ||
    process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ||
    "";

  if (!expected) {
    return { configured: false, authorized: false };
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const cronHeader = request.headers.get("x-cron-secret")?.trim() ?? "";
  const supplied = bearer || cronHeader;
  if (!supplied) {
    return { configured: true, authorized: false };
  }

  const a = Buffer.from(supplied, "utf8");
  const b = Buffer.from(expected, "utf8");
  return {
    configured: true,
    authorized: a.length === b.length && crypto.timingSafeEqual(a, b),
  };
}

async function handleCronChannelScheduler(request: NextRequest) {
  const check = verifyCronSecret(request);
  if (!check.configured) {
    return NextResponse.json(
      { error: "CRON_SECRET (or TELEGRAM_WEBHOOK_SECRET) is not configured" },
      { status: 503 }
    );
  }
  if (!check.authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rawLimit = Number(
      new URL(request.url).searchParams.get("limit") ?? "15"
    );
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(20, Math.round(rawLimit)))
      : 15;
    const summary = await processDueChannelPosts({ limit });
    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    console.error("Cron telegram channel scheduler error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Channel scheduler run failed",
      },
      { status: 502 }
    );
  }
}

export async function GET(request: NextRequest) {
  return handleCronChannelScheduler(request);
}

export async function POST(request: NextRequest) {
  return handleCronChannelScheduler(request);
}
