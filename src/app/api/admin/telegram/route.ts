import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { LOCALE_META } from "@/i18n/routing";
import { getServerSession } from "@/lib/auth";
import { saveStockAlertSettings } from "@/lib/catalog-sync";
import {
  tgDeleteWebhook,
  tgGetChatMenuButton,
  tgGetMe,
  tgGetWebhookInfo,
  tgSetChatMenuButton,
  tgSetMyCommands,
  tgSetWebhook,
} from "@/lib/telegram/api";
import {
  getTelegramBotConfig,
  saveTelegramBotConfig,
  saveRequiredChannels,
} from "@/lib/telegram/config";
import { MAX_REQUIRED_CHANNELS, normalizeRequiredChannel } from "@/lib/telegram/channel-types";
import { verifyRequiredChannelAccess } from "@/lib/telegram/required-channels";
import { getBotCommands } from "@/lib/telegram/i18n";
import {
  getPublicAppUrl,
  isTelegramBotConfigured,
} from "@/lib/telegram/notify";
import {
  countActiveBotAlertSubscribers,
  countPendingRestockSubscriptions,
  countTotalBotUsers,
  sendBotAnnouncementBroadcast,
  sendTestStockAlert,
} from "@/lib/telegram/stock-alerts";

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

const TelegramAdminActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("sync_commands") }),
  z.object({
    action: z.literal("save_required_channels"),
    channels: z.array(z.object({ handle: z.string().max(80), enabled: z.boolean() })).max(MAX_REQUIRED_CHANNELS),
  }),
  z.object({ action: z.literal("register_webhook") }),
  z.object({ action: z.literal("delete_webhook") }),
  z.object({ action: z.literal("set_menu_button") }),
  z.object({ action: z.literal("reset_menu_button") }),
  z.object({
    action: z.literal("save_stock_alerts"),
    enabled: z.boolean(),
    minAdded: z.number().int().min(1).max(10_000),
    cooldownMinutes: z.number().int().min(0).max(1440),
  }),
  z.object({
    action: z.literal("save_config"),
    botEnabled: z.boolean(),
    supportUsername: z.string().max(120).optional().nullable(),
    defaultLocale: z.enum(["en", "pt-BR", "vi", "zh", "ru", "ko", "fa", "hi"]),
    welcomeMessageEn: z.string().max(600).optional().nullable(),
    welcomeMessagePt: z.string().max(600).optional().nullable(),
    maintenanceMessageEn: z.string().max(600).optional().nullable(),
    maintenanceMessagePt: z.string().max(600).optional().nullable(),
    adminTelegramIds: z.string().max(500).optional().nullable(),
    defaultOptInNewUsers: z.boolean(),
    stockAlertsEnabled: z.boolean(),
    stockAlertsNotifyRestock: z.boolean(),
    stockAlertsNotifyBackInStock: z.boolean(),
    stockAlertsNotifyNewProduct: z.boolean(),
    stockAlertsMinAdded: z.number().int().min(1).max(10_000),
    stockAlertsCooldownMinutes: z.number().int().min(0).max(1440),
    stockAlertsDigestThreshold: z.number().int().min(1).max(50),
    notifyAdminsLowBalance: z.boolean(),
    notifyAdminsSupplierErrors: z.boolean(),
    notifyAdminsUnderpaid: z.boolean(),
    notifyAdminsManualOrders: z.boolean(),
    notifyCustomersDelivery: z.boolean(),
    notifyCustomersWallet: z.boolean(),
  }),
  z.object({
    action: z.literal("test_stock_alert"),
  }),
  z.object({
    action: z.literal("send_broadcast"),
    messageEn: z.string().min(1).max(3500),
    messagePt: z.string().max(3500).optional().nullable(),
    previewOnly: z.boolean().optional(),
  }),
]);

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  const configured = isTelegramBotConfigured();
  const webhookSecretConfigured = Boolean(
    process.env.TELEGRAM_WEBHOOK_SECRET?.trim()
  );
  const appUrl = getPublicAppUrl();
  const botUsername =
    process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.trim() || "grenshopify_bot";

  const [
    settings,
    totalBotUsers,
    activeBotSubscribers,
    pendingRestockSubscriptions,
  ] = await Promise.all([
    getTelegramBotConfig(),
    countTotalBotUsers(),
    countActiveBotAlertSubscribers(),
    countPendingRestockSubscriptions(),
  ]);

  let botInfo = null;
  let webhookInfo = null;
  let menuButton: {
    type: string;
    text?: string;
    web_app?: { url: string };
  } | null = null;
  if (configured) {
    const [meRes, whRes, mbRes] = await Promise.all([
      tgGetMe(),
      tgGetWebhookInfo(),
      tgGetChatMenuButton(),
    ]);
    if (meRes.ok && meRes.result) {
      botInfo = {
        id: meRes.result.id,
        username: meRes.result.username ?? null,
        firstName: meRes.result.first_name,
      };
    }
    if (whRes.ok && whRes.result) {
      webhookInfo = whRes.result;
    }
    if (mbRes.ok && mbRes.result) {
      menuButton = mbRes.result;
    }
  }

  return NextResponse.json({
    configured,
    botUsername,
    webhookSecretConfigured,
    appUrl,
    miniAppUrl: `${appUrl}/en/tg`,
    botInfo,
    webhookInfo,
    menuButton,
    settings,
    stats: {
      totalBotUsers,
      activeBotSubscribers,
      pendingRestockSubscriptions,
    },
  });
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const parsed = TelegramAdminActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid Telegram bot action", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;

  if (data.action === "save_required_channels") {
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return NextResponse.json({ error: "Send channel settings as JSON." }, { status: 415 });
    }
    const channels = new Map<string, boolean>();
    for (const { handle: input, enabled } of data.channels) {
      const handle = normalizeRequiredChannel(input);
      if (!handle || channels.has(handle)) {
        return NextResponse.json({ error: "Enter a unique public @handle or t.me link for each channel." }, { status: 400 });
      }
      channels.set(handle, enabled);
    }
    const result = await verifyRequiredChannelAccess(
      [...channels].filter(([, enabled]) => enabled).map(([handle]) => handle)
    );
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 422 });
    const requiredChannels = Array.from(channels, ([handle, enabled]) => ({
      handle,
      enabled,
      title: result.titles.get(handle),
    }));
    await saveRequiredChannels(requiredChannels);
    return NextResponse.json({ requiredChannels });
  }

  if (data.action === "save_config") {
    try {
      const settings = await saveTelegramBotConfig({
        botEnabled: data.botEnabled,
        supportUsername: data.supportUsername,
        defaultLocale: data.defaultLocale,
        welcomeMessageEn: data.welcomeMessageEn,
        welcomeMessagePt: data.welcomeMessagePt,
        maintenanceMessageEn: data.maintenanceMessageEn,
        maintenanceMessagePt: data.maintenanceMessagePt,
        adminTelegramIds: data.adminTelegramIds,
        defaultOptInNewUsers: data.defaultOptInNewUsers,
        stockAlertsEnabled: data.stockAlertsEnabled,
        stockAlertsNotifyRestock: data.stockAlertsNotifyRestock,
        stockAlertsNotifyBackInStock: data.stockAlertsNotifyBackInStock,
        stockAlertsNotifyNewProduct: data.stockAlertsNotifyNewProduct,
        stockAlertsMinAdded: data.stockAlertsMinAdded,
        stockAlertsCooldownMinutes: data.stockAlertsCooldownMinutes,
        stockAlertsDigestThreshold: data.stockAlertsDigestThreshold,
        notifyAdminsLowBalance: data.notifyAdminsLowBalance,
        notifyAdminsSupplierErrors: data.notifyAdminsSupplierErrors,
        notifyAdminsUnderpaid: data.notifyAdminsUnderpaid,
        notifyAdminsManualOrders: data.notifyAdminsManualOrders,
        notifyCustomersDelivery: data.notifyCustomersDelivery,
        notifyCustomersWallet: data.notifyCustomersWallet,
      });
      return NextResponse.json({ ok: true, settings });
    } catch (error) {
      return NextResponse.json(
        {
          error:
            error instanceof Error
              ? error.message
              : "Failed to save bot configuration",
        },
        { status: 400 }
      );
    }
  }

  if (data.action === "save_stock_alerts") {
    await saveStockAlertSettings({
      enabled: data.enabled,
      minAdded: data.minAdded,
      cooldownMinutes: data.cooldownMinutes,
    });
    const settings = await getTelegramBotConfig();
    return NextResponse.json({ ok: true, settings });
  }

  if (!isTelegramBotConfigured()) {
    return NextResponse.json(
      { error: "TELEGRAM_BOT_TOKEN is not configured" },
      { status: 400 }
    );
  }

  if (data.action === "sync_commands") {
    const results = await Promise.all(
      LOCALE_META.map((item) =>
        tgSetMyCommands(getBotCommands(item.code), item.tgLangCode)
      )
    );
    const enRes = results[LOCALE_META.findIndex((m) => m.code === "en")];
    if (!enRes?.ok) {
      return NextResponse.json(
        { error: enRes?.error || "Failed to sync bot commands" },
        { status: 400 }
      );
    }
    return NextResponse.json({
      ok: true,
      syncedLocales: LOCALE_META.filter((_, idx) => results[idx]?.ok).map(
        (m) => m.code
      ),
    });
  }

  if (data.action === "register_webhook") {
    const appUrl = getPublicAppUrl();
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "";
    if (!appUrl.startsWith("https://")) {
      return NextResponse.json(
        {
          error:
            "NEXT_PUBLIC_APP_URL must start with https:// to register a Telegram webhook. Use `npm run bot:dev` for local polling.",
        },
        { status: 400 }
      );
    }
    if (!secret) {
      return NextResponse.json(
        { error: "TELEGRAM_WEBHOOK_SECRET is not set in .env" },
        { status: 400 }
      );
    }

    const webhookUrl = `${appUrl}/api/telegram/webhook`;
    const whRes = await tgSetWebhook(webhookUrl, secret);
    await Promise.all(
      LOCALE_META.map((item) =>
        tgSetMyCommands(getBotCommands(item.code), item.tgLangCode)
      )
    );

    if (!whRes.ok) {
      return NextResponse.json(
        { error: whRes.error || "Failed to register Telegram webhook" },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true, webhookUrl });
  }

  if (data.action === "delete_webhook") {
    const delRes = await tgDeleteWebhook(false);
    if (!delRes.ok) {
      return NextResponse.json(
        { error: delRes.error || "Failed to clear Telegram webhook" },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (data.action === "set_menu_button") {
    const appUrl = getPublicAppUrl();
    if (!appUrl.startsWith("https://")) {
      return NextResponse.json(
        {
          error:
            "NEXT_PUBLIC_APP_URL must start with https:// (use a Cloudflare/ngrok HTTPS URL locally or your production domain) to attach the Telegram Mini App Menu Button.",
        },
        { status: 400 }
      );
    }
    const miniAppUrl = `${appUrl}/en/tg`;
    const mbRes = await tgSetChatMenuButton({
      type: "web_app",
      text: "Open Shop",
      web_app: { url: miniAppUrl },
    });
    if (!mbRes.ok) {
      return NextResponse.json(
        { error: mbRes.error || "Failed to set Telegram Mini App Menu Button" },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true, miniAppUrl });
  }

  if (data.action === "reset_menu_button") {
    const mbRes = await tgSetChatMenuButton({ type: "default" });
    if (!mbRes.ok) {
      return NextResponse.json(
        { error: mbRes.error || "Failed to reset Menu Button" },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (data.action === "test_stock_alert") {
    const res = await sendTestStockAlert();
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error || "Failed to send test alert in bot" },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true, sentCount: res.sentCount });
  }

  if (data.action === "send_broadcast") {
    const res = await sendBotAnnouncementBroadcast({
      messageEn: data.messageEn,
      messagePt: data.messagePt,
      previewOnly: data.previewOnly,
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error || "Failed to send broadcast" },
        { status: 400 }
      );
    }
    return NextResponse.json(res);
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
