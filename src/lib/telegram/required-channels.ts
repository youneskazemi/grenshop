import { callTelegramApi, tgGetMe, type TelegramApiOptions } from "@/lib/telegram/api";

export async function verifyRequiredChannelAccess(channels: string[], opts?: TelegramApiOptions) {
  if (!channels.length) return { ok: true as const, titles: new Map<string, string>() };
  const bot = await tgGetMe(opts);
  if (!bot.ok || !bot.result) {
    return { ok: false as const, error: "Could not reach the Telegram bot. Check its connection and try again." };
  }
  const botId = bot.result.id;
  const checks = await Promise.all(channels.map(async (channel) => {
    const chat = await callTelegramApi<{ type: string; id: number; title?: string }>("getChat", { chat_id: channel }, opts);
    if (!chat.ok || chat.result?.type !== "channel") {
      return { error: `Could not verify ${channel} as a public Telegram channel. Check the handle and bot access.` };
    }
    const member = await callTelegramApi<{ status: string }>(
      "getChatMember", { chat_id: chat.result.id, user_id: botId }, opts
    );
    if (!member.ok || !member.result) return { error: `Could not check the bot’s access to ${channel}. Try again.` };
    if (!["administrator", "creator"].includes(member.result.status)) {
      return { error: `Make the bot an admin in ${channel}, then save again.` };
    }
    return { channel, title: chat.result.title?.trim() || channel };
  }));
  const titles = new Map<string, string>();
  for (const check of checks) {
    if (check.error !== undefined) return { ok: false as const, error: check.error };
    titles.set(check.channel, check.title);
  }
  return { ok: true as const, titles };
}

export async function checkRequiredChannels(userId: number, channels: readonly string[], opts?: TelegramApiOptions) {
  if (channels.some((channel) => !/^@[a-z][a-z0-9_]{4,31}$/.test(channel))) {
    return { unavailable: true, missing: [] };
  }

  const checks = await Promise.all(channels.map(async (channel) => {
    const response = await callTelegramApi<{ status: string }>(
      "getChatMember",
      { chat_id: channel, user_id: userId },
      opts
    );
    if (!response.ok) return "unavailable";
    switch (response.result?.status) {
      case "creator":
      case "administrator":
      case "member":
        return "joined";
      case "left":
      case "kicked":
        return "missing";
      default:
        return "unavailable";
    }
  }));

  return {
    unavailable: checks.includes("unavailable"),
    missing: channels.filter((_, index) => checks[index] === "missing"),
  };
}
