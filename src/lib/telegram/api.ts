import crypto from "node:crypto";
import { redactTelegramToken } from "@/lib/telegram/notify";

export interface TelegramUser {
  id: number;
  is_bot?: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface TelegramChat {
  id: number;
  type: "private" | "group" | "supergroup" | "channel";
  username?: string;
  first_name?: string;
  last_name?: string;
}

export interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  date: number;
  text?: string;
}

export interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

export interface KeyboardButton {
  text: string;
}

export interface ReplyKeyboardMarkup {
  keyboard: KeyboardButton[][];
  resize_keyboard?: boolean;
  is_persistent?: boolean;
}

export interface BotCommand {
  command: string;
  description: string;
}

export interface TelegramApiOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function getBotToken(): string {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
}

export function verifyTelegramWebhookSecret(headerValue: string | null): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "";
  if (!expected || !headerValue) {
    return false;
  }
  const a = Buffer.from(headerValue.trim(), "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function callTelegramApi<T = unknown>(
  method: string,
  payload: Record<string, unknown>,
  options?: TelegramApiOptions
): Promise<{
  ok: boolean;
  status?: number;
  result?: T;
  error?: string;
  description?: string;
}> {
  const token = getBotToken();
  if (!token) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN is not configured" };
  }

  const doFetch = options?.fetchImpl ?? fetch;
  try {
    const res = await doFetch(
      `https://api.telegram.org/bot${token}/${method}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        redirect: "error",
        signal: AbortSignal.timeout(options?.timeoutMs ?? 12_000),
      }
    );

    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: T;
      description?: string;
    } | null;

    if (res.ok && json?.ok) {
      return { ok: true, status: res.status, result: json.result };
    }

    const desc = json?.description?.trim() || `HTTP ${res.status}`;
    return {
      ok: false,
      status: res.status,
      description: desc,
      error: redactTelegramToken(desc),
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : `Telegram ${method} failed`;
    return { ok: false, error: redactTelegramToken(msg) };
  }
}

export async function tgSendMessage(
  chatId: number | string,
  htmlText: string,
  extra?: {
    reply_markup?: InlineKeyboardMarkup | ReplyKeyboardMarkup;
    disable_web_page_preview?: boolean;
    disable_notification?: boolean;
  },
  options?: TelegramApiOptions
) {
  return callTelegramApi<TelegramMessage>(
    "sendMessage",
    {
      chat_id: chatId,
      text: htmlText.slice(0, 4096),
      parse_mode: "HTML",
      disable_web_page_preview: extra?.disable_web_page_preview ?? true,
      ...(extra?.disable_notification !== undefined
        ? { disable_notification: extra.disable_notification }
        : {}),
      ...(extra?.reply_markup ? { reply_markup: extra.reply_markup } : {}),
    },
    options
  );
}

export async function tgSendPhotoUrl(
  chatId: number | string,
  photoUrl: string,
  caption?: string,
  extra?: {
    reply_markup?: InlineKeyboardMarkup;
    disable_notification?: boolean;
  },
  options?: TelegramApiOptions
) {
  return callTelegramApi<TelegramMessage>(
    "sendPhoto",
    {
      chat_id: chatId,
      photo: photoUrl,
      ...(caption ? { caption: caption.slice(0, 1024), parse_mode: "HTML" } : {}),
      ...(extra?.disable_notification !== undefined
        ? { disable_notification: extra.disable_notification }
        : {}),
      ...(extra?.reply_markup ? { reply_markup: extra.reply_markup } : {}),
    },
    options
  );
}

export async function tgSendVideoUrl(
  chatId: number | string,
  videoUrl: string,
  caption?: string,
  extra?: {
    reply_markup?: InlineKeyboardMarkup;
    disable_notification?: boolean;
  },
  options?: TelegramApiOptions
) {
  return callTelegramApi<TelegramMessage>(
    "sendVideo",
    {
      chat_id: chatId,
      video: videoUrl,
      ...(caption ? { caption: caption.slice(0, 1024), parse_mode: "HTML" } : {}),
      ...(extra?.disable_notification !== undefined
        ? { disable_notification: extra.disable_notification }
        : {}),
      ...(extra?.reply_markup ? { reply_markup: extra.reply_markup } : {}),
    },
    options
  );
}

export async function tgSendDocumentUrl(
  chatId: number | string,
  documentUrl: string,
  caption?: string,
  extra?: {
    reply_markup?: InlineKeyboardMarkup;
    disable_notification?: boolean;
  },
  options?: TelegramApiOptions
) {
  return callTelegramApi<TelegramMessage>(
    "sendDocument",
    {
      chat_id: chatId,
      document: documentUrl,
      ...(caption ? { caption: caption.slice(0, 1024), parse_mode: "HTML" } : {}),
      ...(extra?.disable_notification !== undefined
        ? { disable_notification: extra.disable_notification }
        : {}),
      ...(extra?.reply_markup ? { reply_markup: extra.reply_markup } : {}),
    },
    options
  );
}

export async function tgPinChatMessage(
  chatId: number | string,
  messageId: number,
  disableNotification = true,
  options?: TelegramApiOptions
) {
  return callTelegramApi<boolean>(
    "pinChatMessage",
    {
      chat_id: chatId,
      message_id: messageId,
      disable_notification: disableNotification,
    },
    options
  );
}

export async function tgGetChat(
  chatId: number | string,
  options?: TelegramApiOptions
) {
  return callTelegramApi<{
    id: number;
    type: string;
    title?: string;
    username?: string;
  }>("getChat", { chat_id: chatId }, options);
}

export async function tgEditMessageText(
  chatId: number | string,
  messageId: number,
  htmlText: string,
  extra?: {
    reply_markup?: InlineKeyboardMarkup;
    disable_web_page_preview?: boolean;
  },
  options?: TelegramApiOptions
) {
  const res = await callTelegramApi<TelegramMessage | boolean>(
    "editMessageText",
    {
      chat_id: chatId,
      message_id: messageId,
      text: htmlText.slice(0, 4096),
      parse_mode: "HTML",
      disable_web_page_preview: extra?.disable_web_page_preview ?? true,
      ...(extra?.reply_markup ? { reply_markup: extra.reply_markup } : {}),
    },
    options
  );

  if (
    !res.ok &&
    res.description?.toLowerCase().includes("message is not modified")
  ) {
    return { ok: true };
  }
  return res;
}

export async function tgAnswerCallbackQuery(
  callbackQueryId: string,
  text?: string,
  showAlert = false,
  options?: TelegramApiOptions
) {
  return callTelegramApi<boolean>(
    "answerCallbackQuery",
    {
      callback_query_id: callbackQueryId,
      ...(text ? { text: text.slice(0, 200) } : {}),
      ...(showAlert ? { show_alert: true } : {}),
    },
    options
  );
}

type TelegramVideoOptions = { width?: number; height?: number; duration?: number; supports_streaming?: true };

export async function tgSendMediaBuffer(
  chatId: number | string,
  mediaType: "photo" | "video" | "document",
  buffer: Buffer,
  filename: string,
  mimeType: string,
  caption?: string,
  extra?: {
    reply_markup?: InlineKeyboardMarkup;
    disable_notification?: boolean;
    plainCaption?: boolean;
    validatedHtmlCaption?: boolean;
    protectContent?: boolean;
    videoOptions?: TelegramVideoOptions;
  },
  options?: TelegramApiOptions
): Promise<{
  ok: boolean;
  status?: number;
  result?: TelegramMessage;
  error?: string;
  description?: string;
}> {
  const token = getBotToken();
  if (!token) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN is not configured" };
  }

  const endpoint =
    mediaType === "video"
      ? "sendVideo"
      : mediaType === "document"
        ? "sendDocument"
        : "sendPhoto";

  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append(
    mediaType,
    new Blob([new Uint8Array(buffer)], { type: mimeType || "application/octet-stream" }),
    filename
  );
  if (caption) {
    form.append("caption", extra?.validatedHtmlCaption ? caption : caption.slice(0, 1024));
    if (!extra?.plainCaption) form.append("parse_mode", "HTML");
  }
  if (mediaType === "video" && extra?.videoOptions) {
    for (const [key, value] of Object.entries(extra.videoOptions)) {
      if (value !== undefined) form.append(key, String(value));
    }
  }
  if (extra?.protectContent) form.append("protect_content", "true");
  if (extra?.disable_notification !== undefined) {
    form.append("disable_notification", String(extra.disable_notification));
  }
  if (extra?.reply_markup) {
    form.append("reply_markup", JSON.stringify(extra.reply_markup));
  }

  const doFetch = options?.fetchImpl ?? fetch;
  try {
    const res = await doFetch(
      `https://api.telegram.org/bot${token}/${endpoint}`,
      {
        method: "POST",
        body: form,
        redirect: "error",
        signal: AbortSignal.timeout(options?.timeoutMs ?? 25_000),
      }
    );

    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: TelegramMessage;
      description?: string;
    } | null;

    if (res.ok && json?.ok) {
      return { ok: true, status: res.status, result: json.result };
    }

    const desc = json?.description?.trim() || `HTTP ${res.status}`;
    return {
      ok: false,
      status: res.status,
      description: desc,
      error: redactTelegramToken(desc),
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : `Telegram ${endpoint} failed`;
    return { ok: false, error: redactTelegramToken(msg) };
  }
}

export async function tgSendMediaGroupBuffer(
  chatId: number | string,
  items: Array<{ mediaType: "photo" | "video"; buffer: Buffer; filename: string; mimeType: string; caption?: string; videoOptions?: TelegramVideoOptions }>,
  options?: TelegramApiOptions
): Promise<{ ok: boolean; result?: TelegramMessage[]; error?: string }> {
  const token = getBotToken();
  if (!token) return { ok: false, error: "TELEGRAM_BOT_TOKEN is not configured" };
  if (items.length < 2 || items.length > 10) return { ok: false, error: "A media group needs 2 to 10 items" };

  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("media", JSON.stringify(items.map((item, index) => ({
    type: item.mediaType,
    media: `attach://file${index}`,
    ...(item.caption ? { caption: item.caption, parse_mode: "HTML" } : {}),
    ...(item.mediaType === "video" ? item.videoOptions : undefined),
  }))));
  items.forEach((item, index) => form.append(
    `file${index}`,
    new Blob([new Uint8Array(item.buffer)], { type: item.mimeType }),
    item.filename,
  ));

  try {
    const response = await (options?.fetchImpl ?? fetch)(
      `https://api.telegram.org/bot${token}/sendMediaGroup`,
      { method: "POST", body: form, redirect: "error", signal: AbortSignal.timeout(options?.timeoutMs ?? 45_000) },
    );
    const json = await response.json().catch(() => null) as { ok?: boolean; result?: TelegramMessage[]; description?: string } | null;
    if (response.ok && json?.ok) return { ok: true, result: json.result };
    const description = json?.description?.trim() || `HTTP ${response.status}`;
    return { ok: false, error: redactTelegramToken(description) };
  } catch (error) {
    return { ok: false, error: redactTelegramToken(error instanceof Error ? error.message : "Telegram sendMediaGroup failed") };
  }
}

export async function tgSendPhotoBuffer(
  chatId: number | string,
  pngBuffer: Buffer,
  filename: string,
  caption?: string,
  replyMarkup?: InlineKeyboardMarkup,
  options?: TelegramApiOptions
): Promise<{ ok: boolean; result?: TelegramMessage; error?: string }> {
  return tgSendMediaBuffer(
    chatId,
    "photo",
    pngBuffer,
    filename,
    "image/png",
    caption,
    replyMarkup ? { reply_markup: replyMarkup } : undefined,
    options
  );
}

export async function tgSetMyCommands(
  commands: BotCommand[],
  languageCode?: string,
  options?: TelegramApiOptions
) {
  return callTelegramApi<boolean>(
    "setMyCommands",
    {
      commands,
      ...(languageCode ? { language_code: languageCode } : {}),
    },
    options
  );
}

export async function tgSetWebhook(
  url: string,
  secretToken: string,
  options?: TelegramApiOptions
) {
  return callTelegramApi<boolean>(
    "setWebhook",
    {
      url,
      secret_token: secretToken,
      allowed_updates: ["message", "callback_query"],
    },
    options
  );
}

export async function tgDeleteWebhook(
  dropPendingUpdates = false,
  options?: TelegramApiOptions
) {
  return callTelegramApi<boolean>(
    "deleteWebhook",
    { drop_pending_updates: dropPendingUpdates },
    options
  );
}

export async function tgGetWebhookInfo(options?: TelegramApiOptions) {
  return callTelegramApi<{
    url: string;
    has_custom_certificate: boolean;
    pending_update_count: number;
    last_error_date?: number;
    last_error_message?: string;
  }>("getWebhookInfo", {}, options);
}

export async function tgGetMe(options?: TelegramApiOptions) {
  return callTelegramApi<TelegramUser>("getMe", {}, options);
}

export async function tgSetChatMenuButton(
  menuButton:
    | { type: "web_app"; text: string; web_app: { url: string } }
    | { type: "default" }
    | { type: "commands" },
  chatId?: number | string,
  options?: TelegramApiOptions
) {
  return callTelegramApi<boolean>(
    "setChatMenuButton",
    {
      ...(chatId !== undefined ? { chat_id: chatId } : {}),
      menu_button: menuButton,
    },
    options
  );
}

export async function tgGetChatMenuButton(
  chatId?: number | string,
  options?: TelegramApiOptions
) {
  return callTelegramApi<{
    type: string;
    text?: string;
    web_app?: { url: string };
  }>(
    "getChatMenuButton",
    chatId !== undefined ? { chat_id: chatId } : {},
    options
  );
}

export async function tgGetUpdates(
  offset?: number,
  timeoutSeconds = 25,
  options?: TelegramApiOptions
) {
  return callTelegramApi<TelegramUpdate[]>(
    "getUpdates",
    {
      ...(offset !== undefined ? { offset } : {}),
      timeout: timeoutSeconds,
      allowed_updates: ["message", "callback_query"],
    },
    {
      ...options,
      timeoutMs: (timeoutSeconds + 10) * 1000,
    }
  );
}
