import { and, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { telegramFreeDrops } from "@/db/schema";
import { callTelegramApi, tgSendMediaBuffer, tgSendMessage, type TelegramApiOptions } from "@/lib/telegram/api";
import { readChannelMediaFile } from "@/lib/telegram/channel-media";
import { formatDropText, FREE_DROP_ID } from "@/lib/telegram/free-drop-types";
import type { BotLocale } from "@/lib/telegram/i18n";

const messages: Record<BotLocale, [string, string, string, string]> = {
  en: ["This free drop isn’t available right now.", "We couldn’t verify your channel membership. Try again in a moment.", "This download is temporarily unavailable.", "The download didn’t send. Open the claim link again to retry."],
  vi: ["Quà tặng này hiện không khả dụng.", "Chưa thể xác minh bạn đã tham gia kênh. Vui lòng thử lại sau.", "Tệp tải xuống tạm thời không khả dụng.", "Không gửi được tệp. Hãy mở lại liên kết nhận quà để thử lại."],
  zh: ["此免费资源目前无法领取。", "暂时无法验证你的频道成员身份，请稍后重试。", "暂时无法下载此文件。", "文件未能发送，请重新打开领取链接再试。"],
  ru: ["Этот подарок сейчас недоступен.", "Не удалось проверить подписку на канал. Попробуйте чуть позже.", "Файл временно недоступен.", "Не удалось отправить файл. Откройте ссылку ещё раз."],
  ko: ["이 무료 자료는 지금 받을 수 없어요.", "채널 가입 여부를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.", "지금은 파일을 다운로드할 수 없어요.", "파일을 보내지 못했어요. 받기 링크를 다시 열어 주세요."],
  fa: ["این هدیهٔ رایگان فعلاً در دسترس نیست.", "عضویت شما در کانال تأیید نشد. کمی بعد دوباره امتحان کنید.", "دانلود این فایل موقتاً در دسترس نیست.", "فایل ارسال نشد. برای تلاش دوباره، لینک دریافت را باز کنید."],
  hi: ["यह मुफ़्त सामग्री अभी उपलब्ध नहीं है।", "चैनल की सदस्यता की पुष्टि नहीं हो सकी। थोड़ी देर बाद फिर कोशिश करें।", "यह फ़ाइल अभी डाउनलोड के लिए उपलब्ध नहीं है।", "फ़ाइल नहीं भेजी जा सकी। फिर कोशिश करने के लिए लिंक दोबारा खोलें।"],
  "pt-BR": ["Este drop grátis não está disponível no momento.", "Não conseguimos verificar sua inscrição. Tente novamente em instantes.", "O download está temporariamente indisponível.", "Não conseguimos enviar o arquivo. Abra o link do drop novamente para tentar de novo."],
};

export async function claimFreeDrop({ id, userId, chatId, locale, joinLabel, confirmLabel, opts }: {
  id: string;
  userId: number;
  chatId: number;
  locale: BotLocale;
  joinLabel: (name: string) => string;
  confirmLabel: string;
  opts?: TelegramApiOptions;
}) {
  // Never send a download to a group, even if an old claim button was forwarded there.
  if (chatId !== userId) return;
  const [unavailable, verifyFailed, missingFile, sendFailed] = messages[locale];
  const [drop] = FREE_DROP_ID.test(id) ? await db.select().from(telegramFreeDrops)
    .where(eq(telegramFreeDrops.id, id)).limit(1) : [];
  if (!drop || drop.status !== "published" || (drop.expiresAt && drop.expiresAt.getTime() <= Date.now())) {
    return tgSendMessage(chatId, unavailable, undefined, opts);
  }
  const membership = await callTelegramApi<{ status: string }>(
    "getChatMember", { chat_id: drop.channelChatId, user_id: userId }, opts
  );
  const retry = { text: confirmLabel, callback_data: `drop:${id}` };
  const status = membership.ok ? membership.result?.status : undefined;
  const title = formatDropText(drop.title);
  const description = formatDropText(drop.preview);
  if (status === "left" || status === "kicked") {
    return tgSendMessage(chatId, `${title}\n${description}`, {
      reply_markup: { inline_keyboard: [
        [{ text: joinLabel(drop.channelTitle), url: `https://t.me/${drop.channelUsername}` }],
        [retry],
      ] },
    }, opts);
  }
  if (status !== "member" && status !== "administrator" && status !== "creator") {
    return tgSendMessage(chatId, verifyFailed, {
      reply_markup: { inline_keyboard: [[retry]] },
    }, opts);
  }
  const file = await readChannelMediaFile(drop.filePath);
  if (!file || file.buffer.length !== drop.fileSizeBytes) {
    return tgSendMessage(chatId, missingFile, undefined, opts);
  }
  const [stillOpen] = await db.select({ id: telegramFreeDrops.id }).from(telegramFreeDrops).where(and(
    eq(telegramFreeDrops.id, drop.id), eq(telegramFreeDrops.status, "published"),
    or(isNull(telegramFreeDrops.expiresAt), gt(telegramFreeDrops.expiresAt, new Date())),
  )).limit(1);
  if (!stillOpen) return tgSendMessage(chatId, unavailable, undefined, opts);

  const sent = await tgSendMediaBuffer(chatId, "document", file.buffer, drop.fileName, file.mimeType,
    `${title}\n\n${description}`, { validatedHtmlCaption: true, protectContent: true }, opts);
  if (!sent.ok) {
    await tgSendMessage(chatId, sendFailed, undefined, opts);
  }
}
