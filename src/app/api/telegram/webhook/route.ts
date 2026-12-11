import { NextRequest, NextResponse } from "next/server";
import {
  type TelegramUpdate,
  verifyTelegramWebhookSecret,
} from "@/lib/telegram/api";
import { handleTelegramUpdate } from "@/lib/telegram/bot";
import { redactTelegramToken } from "@/lib/telegram/notify";

export async function POST(request: NextRequest) {
  const secretConfigured = Boolean(process.env.TELEGRAM_WEBHOOK_SECRET?.trim());
  if (!secretConfigured) {
    return NextResponse.json(
      { error: "TELEGRAM_WEBHOOK_SECRET is not configured" },
      { status: 503 }
    );
  }

  const headerSecret = request.headers.get("x-telegram-bot-api-secret-token");
  if (!verifyTelegramWebhookSecret(headerSecret)) {
    return NextResponse.json(
      { error: "Invalid Telegram webhook secret" },
      { status: 401 }
    );
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  try {
    await handleTelegramUpdate(update);
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Telegram update handler error";
    console.error("POST /api/telegram/webhook error:", redactTelegramToken(msg));
  }

  return NextResponse.json({ ok: true });
}
