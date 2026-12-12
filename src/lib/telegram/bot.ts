import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/db";
import {
  orders,
  products,
  type TelegramBotSessionState,
  type UsdtNetwork,
  walletTopups,
} from "@/db/schema";
import {
  getProductByIdWithStock,
  getProductBySlugWithStock,
  listProductsWithStock,
  listSiblingProductsByBrand,
  type ProductWithStock,
} from "@/lib/catalog";
import {
  getCatalogFeedConfig,
  syncConfiguredCatalogFeed,
} from "@/lib/catalog-sync";
import { formatPriceUsdt } from "@/lib/format";
import {
  fulfillCanbosoOrder,
  syncCanbosoOrderStatus,
} from "@/lib/fulfillment/canboso";
import { processPaymentWebhookEvent } from "@/lib/fulfillment/service";
import { createCryptoOrder, OrderCreationError } from "@/lib/orders/create";
import { getActivePaymentProviderName, getPaymentProvider } from "@/lib/payments";
import { listEnabledPaymentMethods } from "@/lib/payments/methods";
import {
  formatMethodBadge,
  formatNetworkDisplay,
  type PaymentMethodDTO,
} from "@/lib/payments/presets";
import { signSandboxWebhook } from "@/lib/payments/sandbox";
import {
  classifyProduct,
  cleanProductTitle,
  COLLECTION_ORDER,
  parseProductDescription,
  type StorefrontCollectionId,
} from "@/lib/product-catalog-meta";
import {
  fetchCanbosoBalance,
  resolveCanbosoKey,
  validateOrderSupplierInputs,
} from "@/lib/suppliers/canboso";
import { isAdminTelegramId } from "@/lib/telegram-auth";
import {
  type InlineKeyboardButton,
  type InlineKeyboardMarkup,
  type ReplyKeyboardMarkup,
  type TelegramApiOptions,
  type TelegramUpdate,
  type TelegramUser,
  tgAnswerCallbackQuery,
  tgEditMessageText,
  tgSendMessage,
  tgSendPhotoBuffer,
} from "@/lib/telegram/api";
import {
  type BotLocale,
  COLLECTION_ICONS,
  getBotDict,
  isBotLocale,
  matchReplyButton,
  normalizeBotLocale,
  SUPPORTED_BOT_LOCALES,
} from "@/lib/telegram/i18n";
import {
  getTelegramBotConfig,
  type TelegramBotSettings,
} from "@/lib/telegram/config";
import {
  DEFAULT_LOW_BALANCE_THRESHOLD_CENTS,
  escapeTelegramHtml,
  getPublicAppUrl,
} from "@/lib/telegram/notify";
import { checkRequiredChannels } from "@/lib/telegram/required-channels";
import { claimFreeDrop } from "@/lib/telegram/free-drops";
import {
  isSubscribedToRestock,
  setUserStockAlertsOptIn,
  subscribeToRestock,
  unsubscribeFromRestock,
} from "@/lib/telegram/stock-alerts";
import {
  ensureTelegramUser,
  getBotSession,
  resetBotWizard,
  updateBotSession,
} from "@/lib/telegram/user";
import {
  createAndPayOrderWithWallet,
  createWalletTopup,
  getUserWalletBalance,
  getUserWalletSummary,
  processWalletTopupWebhookEvent,
  WalletError,
} from "@/lib/wallet/service";

const PAGE_SIZE = 6;
const ORDERS_PAGE_SIZE = 6;

function buildPaymentMethodKeyboard(
  methods: PaymentMethodDTO[],
  prefix: "bp:pm" | "wt:pm",
  cancelLabel: string
): InlineKeyboardButton[][] {
  const rows: InlineKeyboardButton[][] = [];
  for (let i = 0; i < methods.length; i += 2) {
    rows.push(
      methods.slice(i, i + 2).map((m) => ({
        text: m.label,
        callback_data: `${prefix}:${m.id}`.slice(0, 64),
      }))
    );
  }
  rows.push([{ text: cancelLabel, callback_data: "bx" }]);
  return rows;
}

async function sendMaintenanceReply(
  chatId: number | string,
  locale: BotLocale,
  botConfig: TelegramBotSettings,
  opts?: TelegramApiOptions
) {
  const isPt = locale === "pt-BR";
  const d = getBotDict(locale);
  const custom = isPt
    ? botConfig.maintenanceMessagePt || botConfig.maintenanceMessageEn
    : botConfig.maintenanceMessageEn || botConfig.maintenanceMessagePt;
  const message =
    custom ||
    (isPt
      ? "🛠 O bot GrenShop esta em manutencao rapida no momento. Tente novamente em breve ou fale com o suporte."
      : "🛠 The GrenShop bot is temporarily paused for maintenance. Please try again shortly or message support.");
  const supportUsername = botConfig.supportUsername;

  return tgSendMessage(
    chatId,
    escapeTelegramHtml(message),
    {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: d.btnContactSupport(supportUsername),
              url: `https://t.me/${supportUsername}`,
            },
          ],
        ],
      },
    },
    opts
  );
}

function isPublicButtonUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return (
      host !== "localhost" &&
      host !== "127.0.0.1" &&
      !host.endsWith(".localhost")
    );
  } catch {
    return false;
  }
}

function buildLanguageKeyboard(
  activeLocale: BotLocale,
  backLabel: string
): InlineKeyboardButton[][] {
  const rows: InlineKeyboardButton[][] = [];
  for (let i = 0; i < SUPPORTED_BOT_LOCALES.length; i += 2) {
    rows.push(
      SUPPORTED_BOT_LOCALES.slice(i, i + 2).map((item) => ({
        text: item.code === activeLocale ? `✅ ${item.label}` : item.label,
        callback_data: `lg:${item.code}`,
      }))
    );
  }
  rows.push([{ text: backLabel, callback_data: "m:home" }]);
  return rows;
}

function buildReplyKeyboard(locale: BotLocale): ReplyKeyboardMarkup {
  const d = getBotDict(locale);
  return {
    keyboard: [
      [{ text: d.replyShop }, { text: d.replySearch }],
      [{ text: d.replyWallet }, { text: d.replyOrders }],
      [{ text: d.replyLang }, { text: d.replySupport }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

function getRealEmail(
  dbEmail: string | null | undefined,
  contactEmail: string | null | undefined
): string | null {
  if (contactEmail && contactEmail.includes("@")) {
    return contactEmail;
  }
  if (
    dbEmail &&
    dbEmail.includes("@") &&
    !dbEmail.endsWith("@telegram.grenshop.local")
  ) {
    return dbEmail;
  }
  return null;
}

function getStockBadgeText(
  product: ProductWithStock,
  locale: BotLocale
): string {
  const d = getBotDict(locale);
  if (product.availableStock === null) {
    return d.manualStockLabel;
  }
  if (product.availableStock <= 0) {
    return d.outOfStockLabel;
  }
  return d.inStockLabel(product.availableStock);
}

function getDeliveryIcon(product: ProductWithStock): string {
  return product.fulfillmentMode === "instant_code" ? "⚡" : "🕒";
}

function getProductLocalizedTitle(
  product: ProductWithStock,
  locale: BotLocale
): string {
  const raw = locale === "pt-BR" ? product.titlePt : product.titleEn;
  return cleanProductTitle(raw);
}

function buildProductButtonLabel(
  product: ProductWithStock,
  locale: BotLocale
): string {
  const icon = getDeliveryIcon(product);
  const title = getProductLocalizedTitle(product, locale);
  const price = formatPriceUsdt(product.priceCents);
  const shortTitle = title.length > 34 ? `${title.slice(0, 31)}...` : title;
  return `${icon} ${shortTitle} — ${price}`;
}

async function sendOrEdit(
  chatId: number | string,
  messageId: number | undefined,
  htmlText: string,
  keyboard: InlineKeyboardMarkup,
  opts?: TelegramApiOptions
) {
  if (messageId !== undefined) {
    const res = await tgEditMessageText(
      chatId,
      messageId,
      htmlText,
      { reply_markup: keyboard },
      opts
    );
    if (res.ok) return res;
  }
  return tgSendMessage(chatId, htmlText, { reply_markup: keyboard }, opts);
}

const channelGateCopy: Record<BotLocale, [string, string, string, string]> = {
  en: ["Join the channels below to open the shop.", "We couldn’t verify channel membership. Try again shortly.", "I’ve joined", "Join {name}"],
  vi: ["Tham gia các kênh bên dưới để mở cửa hàng.", "Chưa thể xác minh tư cách thành viên. Vui lòng thử lại sau.", "Tôi đã tham gia", "Tham gia {name}"],
  zh: ["加入以下频道后即可打开商店。", "暂时无法验证频道成员身份，请稍后重试。", "我已加入", "加入 {name}"],
  ru: ["Подпишитесь на каналы ниже, чтобы открыть магазин.", "Не удалось проверить подписку. Попробуйте чуть позже.", "Подписка оформлена", "Подписаться на {name}"],
  ko: ["상점을 열려면 아래 채널에 가입하세요.", "채널 가입 여부를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.", "가입했어요", "{name} 가입"],
  fa: ["برای ورود به فروشگاه، در کانال‌های زیر عضو شوید.", "عضویت در کانال‌ها تأیید نشد. کمی بعد دوباره امتحان کنید.", "عضو شدم", "عضویت در {name}"],
  hi: ["दुकान खोलने के लिए नीचे दिए गए चैनलों से जुड़ें।", "अभी चैनल की सदस्यता की पुष्टि नहीं हो सकी। थोड़ी देर बाद फिर कोशिश करें।", "मैं जुड़ चुका/चुकी हूँ", "{name} से जुड़ें"],
  "pt-BR": ["Entre nos canais abaixo para abrir a loja.", "Não foi possível verificar sua inscrição. Tente novamente em instantes.", "Já entrei", "Entrar em {name}"],
};

function handleDropClaim(id: string, userId: number, chatId: number, locale: BotLocale, opts?: TelegramApiOptions) {
  const [, , confirmLabel, joinButton] = channelGateCopy[locale];
  return claimFreeDrop({ id, userId, chatId, locale, confirmLabel, joinLabel: (name) => joinButton.replace("{name}", () => name), opts });
}

async function showRequiredChannels(
  userId: number,
  chatId: number,
  locale: BotLocale,
  config: TelegramBotSettings,
  opts?: TelegramApiOptions,
  messageId?: number
): Promise<boolean> {
  const channels = new Map(config.requiredChannels.filter((channel) => channel.enabled)
    .map(({ handle, title }) => [handle, title]));
  const { missing, unavailable } = await checkRequiredChannels(userId, [...channels.keys()], opts);
  if (!unavailable && !missing.length) return false;

  const [join, retryLater, confirmJoined, joinButton] = channelGateCopy[locale];
  const d = getBotDict(locale);
  await sendOrEdit(chatId, messageId, unavailable ? retryLater : join, {
    inline_keyboard: [
      ...missing.map((channel) => [{
        text: joinButton.replace("{name}", () => channels.get(channel) || channel),
        url: `https://t.me/${channel.slice(1)}`,
      }]),
      [{ text: confirmJoined, callback_data: "join:check" }],
      [{ text: d.btnWallet, callback_data: "m:wlt" }, { text: d.btnOrders, callback_data: "m:ords" }],
      [{ text: d.replySupport, callback_data: "m:help" }, { text: d.replyLang, callback_data: "m:lang" }],
    ],
  }, opts);
  return true;
}

async function renderHome(params: {
  chatId: number | string;
  messageId?: number;
  telegramId?: string;
  userId: string;
  locale: BotLocale;
  stockAlertsOptIn?: boolean;
  botConfig?: TelegramBotSettings;
  sendReplyKeyboard?: boolean;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  const [balanceCents, activeProducts, botSess, resolvedConfig] =
    await Promise.all([
      getUserWalletBalance(params.userId),
      listProductsWithStock(),
      params.stockAlertsOptIn === undefined && params.telegramId
        ? getBotSession(params.telegramId)
        : Promise.resolve(null),
      params.botConfig
        ? Promise.resolve(params.botConfig)
        : getTelegramBotConfig(),
    ]);

  const alertsOn = params.stockAlertsOptIn ?? botSess?.stockAlertsOptIn ?? true;
  const appUrl = getPublicAppUrl();
  const webUrl = `${appUrl}/${params.locale}`;
  const customWelcome =
    params.locale === "pt-BR"
      ? resolvedConfig.welcomeMessagePt || resolvedConfig.welcomeMessageEn
      : resolvedConfig.welcomeMessageEn || resolvedConfig.welcomeMessagePt;
  const text = [
    `<b>${escapeTelegramHtml(d.homeTitle)}</b>`,
    escapeTelegramHtml(d.homeSubtitle),
    customWelcome ? `\n💬 <i>${escapeTelegramHtml(customWelcome)}</i>` : null,
    ``,
    d.homeWalletLine(escapeTelegramHtml(formatPriceUsdt(balanceCents))),
    d.homeCatalogLine(activeProducts.length),
  ]
    .filter((line): line is string => line !== null)
    .join("\n");

  const miniAppUrl = `${appUrl}/${params.locale}/tg`;
  const rows: InlineKeyboardButton[][] = [];
  if (appUrl.startsWith("https://")) {
    rows.push([
      {
        text:
          params.locale === "pt-BR"
            ? "⚡ Abrir Loja Mini App"
            : "⚡ Open Mini App Store",
        web_app: { url: miniAppUrl },
      },
    ]);
  }
  rows.push(
    [
      { text: d.btnBrowseShop, callback_data: "m:shop" },
      { text: d.btnFeatured, callback_data: "m:feat" },
    ],
    [
      { text: d.btnWallet, callback_data: "m:wlt" },
      { text: d.btnOrders, callback_data: "m:ords" },
    ],
    [{ text: d.btnSearch, callback_data: "m:srch" }]
  );
  if (isPublicButtonUrl(webUrl)) {
    rows[rows.length - 1].push({ text: d.btnOpenWebsite, url: webUrl });
  }
  rows.push([
    alertsOn
      ? { text: d.btnAlertsOn, callback_data: "sa:off" }
      : { text: d.btnAlertsOff, callback_data: "sa:on" },
  ]);

  if (params.sendReplyKeyboard) {
    await tgSendMessage(
      params.chatId,
      text,
      { reply_markup: buildReplyKeyboard(params.locale) },
      params.opts
    );
    return tgSendMessage(
      params.chatId,
      params.locale === "pt-BR"
        ? "👇 <b>Acesso rapido</b>"
        : "👇 <b>Quick Menu</b>",
      { reply_markup: { inline_keyboard: rows } },
      params.opts
    );
  }

  return sendOrEdit(
    params.chatId,
    params.messageId,
    text,
    { inline_keyboard: rows },
    params.opts
  );
}

async function renderCollectionsMenu(params: {
  chatId: number | string;
  messageId?: number;
  locale: BotLocale;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  const allProducts = await listProductsWithStock();
  const counts = new Map<StorefrontCollectionId, number>();

  for (const p of allProducts) {
    const col = classifyProduct(p).collection;
    counts.set(col, (counts.get(col) ?? 0) + 1);
  }

  const rows: InlineKeyboardButton[][] = [];
  const nonEmpty = COLLECTION_ORDER.filter((col) => (counts.get(col) ?? 0) > 0);
  for (let i = 0; i < nonEmpty.length; i += 2) {
    const pair = nonEmpty.slice(i, i + 2).map((col) => ({
      text: `${COLLECTION_ICONS[col]} ${d.collections[col]} (${counts.get(col) ?? 0})`,
      callback_data: `c:${col}:1`,
    }));
    rows.push(pair);
  }

  rows.push([
    { text: d.btnFeatured, callback_data: "m:feat" },
    { text: d.btnSearch, callback_data: "m:srch" },
  ]);
  rows.push([{ text: d.btnBackHome, callback_data: "m:home" }]);

  const text = `${d.shopTitle}\n${escapeTelegramHtml(d.shopSubtitle)}`;
  return sendOrEdit(
    params.chatId,
    params.messageId,
    text,
    { inline_keyboard: rows },
    params.opts
  );
}

async function renderProductList(params: {
  chatId: number | string;
  messageId?: number;
  locale: BotLocale;
  title: string;
  items: ProductWithStock[];
  page: number;
  pageCallbackPrefix: string;
  brandFilters?: {
    collection: StorefrontCollectionId;
    activeBrand?: string;
    brands: { id: string; label: string; count: number }[];
  };
  backCallback: string;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  const totalPages = Math.max(1, Math.ceil(params.items.length / PAGE_SIZE));
  const safePage = Math.max(1, Math.min(totalPages, params.page));
  const slice = params.items.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const lines: string[] = [params.title, ""];
  for (const p of slice) {
    const icon = getDeliveryIcon(p);
    const title = escapeTelegramHtml(getProductLocalizedTitle(p, params.locale));
    const price = escapeTelegramHtml(formatPriceUsdt(p.priceCents));
    const stock = escapeTelegramHtml(getStockBadgeText(p, params.locale));
    lines.push(`${icon} <b>${title}</b>`);
    lines.push(`    ${price} · ${stock}`);
  }
  lines.push("");
  lines.push(`<i>${escapeTelegramHtml(d.pageLabel(safePage, totalPages))}</i>`);

  const rows: InlineKeyboardButton[][] = [];

  if (params.brandFilters && params.brandFilters.brands.length > 1) {
    const topBrands = params.brandFilters.brands.slice(0, 4);
    const brandRow: InlineKeyboardButton[] = [
      {
        text: params.brandFilters.activeBrand
          ? d.allBrands
          : `✓ ${d.allBrands}`,
        callback_data: `c:${params.brandFilters.collection}:1`,
      },
    ];
    for (const b of topBrands) {
      const active = params.brandFilters.activeBrand === b.id;
      brandRow.push({
        text: active ? `✓ ${b.label}` : `${b.label} (${b.count})`,
        callback_data: `cb:${params.brandFilters.collection}:${b.id}:1`,
      });
    }
    for (let i = 0; i < brandRow.length; i += 3) {
      rows.push(brandRow.slice(i, i + 3));
    }
  }

  for (const p of slice) {
    rows.push([
      {
        text: buildProductButtonLabel(p, params.locale),
        callback_data: `p:${p.id}`,
      },
    ]);
  }

  if (totalPages > 1) {
    const navRow: InlineKeyboardButton[] = [];
    if (safePage > 1) {
      navRow.push({
        text: d.prevBtn,
        callback_data: `${params.pageCallbackPrefix}:${safePage - 1}`,
      });
    }
    if (safePage < totalPages) {
      navRow.push({
        text: d.nextBtn,
        callback_data: `${params.pageCallbackPrefix}:${safePage + 1}`,
      });
    }
    if (navRow.length > 0) rows.push(navRow);
  }

  rows.push([
    { text: d.btnBack, callback_data: params.backCallback },
    { text: d.btnBackHome, callback_data: "m:home" },
  ]);

  return sendOrEdit(
    params.chatId,
    params.messageId,
    lines.join("\n"),
    { inline_keyboard: rows },
    params.opts
  );
}

async function renderCollectionProducts(params: {
  chatId: number | string;
  messageId?: number;
  locale: BotLocale;
  collection: StorefrontCollectionId;
  brandFilter?: string;
  page: number;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  const all = await listProductsWithStock();
  const inCol = all.filter(
    (p) => classifyProduct(p).collection === params.collection
  );

  const brandCounts = new Map<string, { id: string; label: string; count: number }>();
  for (const p of inCol) {
    const m = classifyProduct(p);
    const cur = brandCounts.get(m.brandId);
    if (cur) {
      cur.count++;
    } else {
      brandCounts.set(m.brandId, {
        id: m.brandId,
        label: m.brandLabel,
        count: 1,
      });
    }
  }
  const sortedBrands = Array.from(brandCounts.values()).sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label)
  );

  const filtered = params.brandFilter
    ? inCol.filter((p) => classifyProduct(p).brandId === params.brandFilter)
    : inCol;

  const icon = COLLECTION_ICONS[params.collection];
  const colName = d.collections[params.collection];
  const title = `${icon} <b>${escapeTelegramHtml(colName)}</b> (${filtered.length})`;

  return renderProductList({
    chatId: params.chatId,
    messageId: params.messageId,
    locale: params.locale,
    title,
    items: filtered,
    page: params.page,
    pageCallbackPrefix: params.brandFilter
      ? `cb:${params.collection}:${params.brandFilter}`
      : `c:${params.collection}`,
    brandFilters: {
      collection: params.collection,
      activeBrand: params.brandFilter,
      brands: sortedBrands,
    },
    backCallback: "m:shop",
    opts: params.opts,
  });
}

async function renderProductDetail(params: {
  chatId: number | string;
  messageId?: number;
  telegramId?: string;
  locale: BotLocale;
  product: ProductWithStock;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  const p = params.product;
  const meta = classifyProduct(p);
  const title = getProductLocalizedTitle(p, params.locale);
  const rawDesc = params.locale === "pt-BR" ? p.descriptionPt : p.descriptionEn;
  const parsedDesc = parseProductDescription(
    rawDesc,
    meta.collection === "vpn_security"
  );
  const estimate =
    params.locale === "pt-BR" ? p.deliveryEstimatePt : p.deliveryEstimateEn;
  const warranty =
    params.locale === "pt-BR" ? meta.warrantyLabelPt : meta.warrantyLabelEn;
  const siblings = await listSiblingProductsByBrand(p);

  const lines: string[] = [
    `<b>${escapeTelegramHtml(title)}</b>`,
    `<i>${escapeTelegramHtml(meta.brandLabel)} · ${escapeTelegramHtml(d.collections[meta.collection])}</i>`,
    ``,
    `💵 ${d.priceLabel}: <b>${escapeTelegramHtml(formatPriceUsdt(p.priceCents))}</b>`,
    `${getDeliveryIcon(p)} ${d.deliveryLabel}: <b>${escapeTelegramHtml(estimate)}</b>`,
    `📦 ${d.stockLabel}: <b>${escapeTelegramHtml(getStockBadgeText(p, params.locale))}</b>`,
  ];

  if (meta.duration) {
    lines.push(`⏱ ${d.durationLabel}: <b>${escapeTelegramHtml(meta.duration)}</b>`);
  }
  if (meta.quota) {
    lines.push(`📊 ${d.quotaLabel}: <b>${escapeTelegramHtml(meta.quota)}</b>`);
  }
  if (meta.devices) {
    lines.push(`📱 ${d.devicesLabel}: <b>${escapeTelegramHtml(meta.devices)}</b>`);
  }
  if (warranty) {
    lines.push(`🛡 ${d.warrantyLabel}: <b>${escapeTelegramHtml(warranty)}</b>`);
  }
  if (parsedDesc.apiBaseUrl) {
    lines.push(
      `🔗 ${d.apiEndpointLabel}: <code>${escapeTelegramHtml(parsedDesc.apiBaseUrl)}</code>`
    );
  }
  if (parsedDesc.vpnRequired) {
    lines.push(d.vpnWarning);
  }

  const body = parsedDesc.cleanedBody.trim();
  if (body && body !== title) {
    const excerpt = body.length > 750 ? `${body.slice(0, 747)}...` : body;
    lines.push("");
    lines.push(escapeTelegramHtml(excerpt));
  }

  const rows: InlineKeyboardButton[][] = [];
  const outOfStock = p.availableStock !== null && p.availableStock <= 0;
  if (!outOfStock) {
    rows.push([{ text: d.btnBuyNow, callback_data: `b:${p.id}` }]);
  } else if (params.telegramId) {
    const subscribed = await isSubscribedToRestock(params.telegramId, p.id);
    rows.push([
      subscribed
        ? { text: d.btnCancelNotify, callback_data: `ru:${p.id}` }
        : { text: d.btnNotifyRestock, callback_data: `rn:${p.id}` },
    ]);
  }

  const secondRow: InlineKeyboardButton[] = [];
  if (siblings.length > 1) {
    secondRow.push({
      text: d.btnSiblingPlans(siblings.length),
      callback_data: `ps:${p.id}`,
    });
  }
  const webUrl = `${getPublicAppUrl()}/${params.locale}/products/${p.slug}`;
  if (isPublicButtonUrl(webUrl)) {
    secondRow.push({ text: d.btnViewWeb, url: webUrl });
  }
  if (secondRow.length > 0) rows.push(secondRow);

  rows.push([
    { text: d.btnBack, callback_data: `c:${meta.collection}:1` },
    { text: d.btnBackHome, callback_data: "m:home" },
  ]);

  return sendOrEdit(
    params.chatId,
    params.messageId,
    lines.join("\n"),
    { inline_keyboard: rows },
    params.opts
  );
}

async function renderCheckoutSummary(params: {
  chatId: number | string;
  messageId?: number;
  telegramId: string;
  userId: string;
  locale: BotLocale;
  product: ProductWithStock;
  state: TelegramBotSessionState;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  const p = params.product;
  const qty = params.state.quantity ?? 1;
  const months = params.state.slotMonths;
  const multiplier = months && p.supplierProductId === "slot_chatgpt_business" ? months : 1;
  const totalCents = p.priceCents * qty * multiplier;
  const balanceCents = await getUserWalletBalance(params.userId);
  const title = getProductLocalizedTitle(p, params.locale);

  const lines = [
    d.checkoutSummaryTitle,
    ``,
    `📦 <b>${escapeTelegramHtml(title)}</b>`,
    d.checkoutSummaryQty(qty, months),
    params.state.targetEmail
      ? d.checkoutSummaryTargetEmail(escapeTelegramHtml(params.state.targetEmail))
      : null,
    params.state.customerAccounts?.length
      ? d.checkoutSummaryAccounts(
          params.state.customerAccounts.map((a) => escapeTelegramHtml(a))
        )
      : null,
    d.checkoutSummaryTotal(escapeTelegramHtml(formatPriceUsdt(totalCents))),
    d.checkoutSummaryWallet(escapeTelegramHtml(formatPriceUsdt(balanceCents))),
  ].filter(Boolean);

  await updateBotSession(params.telegramId, {
    step: "await_payment_method",
    state: params.state,
  });

  const rows: InlineKeyboardButton[][] = [];
  if (balanceCents >= totalCents) {
    rows.push([
      {
        text: d.btnPayWallet(formatPriceUsdt(totalCents)),
        callback_data: "bp:wlt",
      },
    ]);
  } else {
    const shortfall = formatPriceUsdt(totalCents - balanceCents);
    rows.push([
      {
        text: d.btnTopupFirst(shortfall),
        callback_data: "wt:start",
      },
    ]);
  }

  rows.push([{ text: d.btnPayCrypto, callback_data: "bp:cry" }]);
  rows.push([{ text: d.btnCancel, callback_data: "bx" }]);

  return sendOrEdit(
    params.chatId,
    params.messageId,
    lines.join("\n"),
    { inline_keyboard: rows },
    params.opts
  );
}

async function advanceCheckoutWizard(params: {
  chatId: number | string;
  messageId?: number;
  telegramId: string;
  userId: string;
  dbEmail: string;
  contactEmail: string | null;
  locale: BotLocale;
  product: ProductWithStock;
  state: TelegramBotSessionState;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  const p = params.product;
  const req = p.purchaseRequirements ?? {};
  const isCanboso = p.supplierProvider === "canboso";
  const productType = p.supplierProductType ?? "account";
  const fixedQty = isCanboso
    ? (req.quantityFixed ?? (productType === "slot" ? 1 : undefined))
    : undefined;
  const title = getProductLocalizedTitle(p, params.locale);

  const nextState: TelegramBotSessionState = { ...params.state, productId: p.id };
  if (fixedQty !== undefined && !nextState.quantity) {
    nextState.quantity = fixedQty;
  }

  // Step A: Quantity
  if (!nextState.quantity) {
    const maxQty =
      p.availableStock !== null ? Math.max(1, Math.min(10, p.availableStock)) : 10;
    const qtyChoices = [1, 2, 3, 4, 5].filter((n) => n <= maxQty);
    if (maxQty >= 10) qtyChoices.push(10);

    await updateBotSession(params.telegramId, {
      step: "await_qty",
      state: nextState,
    });

    const rows: InlineKeyboardButton[][] = [
      qtyChoices.map((n) => ({ text: `${n}x`, callback_data: `bq:${n}` })),
      [{ text: d.btnCancel, callback_data: "bx" }],
    ];

    return sendOrEdit(
      params.chatId,
      params.messageId,
      d.checkoutQtyPrompt(
        escapeTelegramHtml(title),
        escapeTelegramHtml(formatPriceUsdt(p.priceCents))
      ),
      { inline_keyboard: rows },
      params.opts
    );
  }

  // Step B: Slot months (slot_chatgpt_business)
  const needsMonths =
    isCanboso &&
    Boolean(req.slotMonths || p.supplierProductId === "slot_chatgpt_business");
  if (needsMonths && !nextState.slotMonths) {
    const allowed =
      req.allowedMonths && req.allowedMonths.length > 0
        ? req.allowedMonths
        : [1, 3, 6, 12];
    await updateBotSession(params.telegramId, {
      step: "await_months",
      state: nextState,
    });

    const rows: InlineKeyboardButton[][] = [];
    for (let i = 0; i < allowed.length; i += 2) {
      rows.push(
        allowed.slice(i, i + 2).map((m) => ({
          text: d.monthOption(m, formatPriceUsdt(p.priceCents * m)),
          callback_data: `bm:${m}`,
        }))
      );
    }
    rows.push([{ text: d.btnCancel, callback_data: "bx" }]);

    return sendOrEdit(
      params.chatId,
      params.messageId,
      d.checkoutMonthsPrompt(
        escapeTelegramHtml(title),
        escapeTelegramHtml(formatPriceUsdt(p.priceCents))
      ),
      { inline_keyboard: rows },
      params.opts
    );
  }

  // Step C: Target email (slot)
  const needsTargetEmail =
    isCanboso && Boolean(req.customerEmail || productType === "slot");
  if (needsTargetEmail && !nextState.targetEmail) {
    await updateBotSession(params.telegramId, {
      step: "await_target_email",
      state: nextState,
    });

    const savedEmail = getRealEmail(params.dbEmail, params.contactEmail);
    const rows: InlineKeyboardButton[][] = [];
    if (savedEmail) {
      rows.push([
        { text: d.btnUseEmail(savedEmail), callback_data: "be:use" },
      ]);
    }
    rows.push([{ text: d.btnCancel, callback_data: "bx" }]);

    return sendOrEdit(
      params.chatId,
      params.messageId,
      d.checkoutTargetEmailPrompt(escapeTelegramHtml(title)),
      { inline_keyboard: rows },
      params.opts
    );
  }

  // Step D: Customer accounts (upgrade_account)
  const needsAccounts =
    isCanboso &&
    Boolean(req.customerAccounts || productType === "upgrade_account");
  if (
    needsAccounts &&
    (!nextState.customerAccounts ||
      nextState.customerAccounts.length !== nextState.quantity)
  ) {
    await updateBotSession(params.telegramId, {
      step: "await_upgrade_accounts",
      state: nextState,
    });

    return sendOrEdit(
      params.chatId,
      params.messageId,
      d.checkoutAccountsPrompt(escapeTelegramHtml(title), nextState.quantity),
      { inline_keyboard: [[{ text: d.btnCancel, callback_data: "bx" }]] },
      params.opts
    );
  }

  // Step E: Confirm & Payment Method
  return renderCheckoutSummary({
    chatId: params.chatId,
    messageId: params.messageId,
    telegramId: params.telegramId,
    userId: params.userId,
    locale: params.locale,
    product: p,
    state: nextState,
    opts: params.opts,
  });
}

async function renderOrderDetail(params: {
  chatId: number | string;
  messageId?: number;
  userId: string;
  isAdmin: boolean;
  locale: BotLocale;
  orderId: string;
  syncSupplier?: boolean;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);

  if (params.syncSupplier) {
    await syncCanbosoOrderStatus(params.orderId, { force: true }).catch(() => {});
  }

  const [row] = await db
    .select({
      order: orders,
      productTitleEn: products.titleEn,
      productTitlePt: products.titlePt,
    })
    .from(orders)
    .innerJoin(products, eq(orders.productId, products.id))
    .where(eq(orders.id, params.orderId))
    .limit(1);

  if (
    !row ||
    (!params.isAdmin && row.order.userId !== params.userId)
  ) {
    return sendOrEdit(
      params.chatId,
      params.messageId,
      d.orderNotFound,
      { inline_keyboard: [[{ text: d.btnBackHome, callback_data: "m:home" }]] },
      params.opts
    );
  }

  const ord = row.order;
  const title = cleanProductTitle(
    params.locale === "pt-BR" ? row.productTitlePt : row.productTitleEn
  );
  const payState = d.paymentStates[ord.paymentStatus] ?? ord.paymentStatus;
  const fulfState =
    d.fulfillmentStates[ord.fulfillmentStatus] ?? ord.fulfillmentStatus;

  const lines: (string | null)[] = [
    d.orderDetailTitle(escapeTelegramHtml(ord.orderNumber)),
    ``,
    `📦 <b>${escapeTelegramHtml(title)}</b> (x${ord.quantity})`,
    `💵 ${d.priceLabel}: <b>${escapeTelegramHtml(formatPriceUsdt(ord.totalPriceCents))}</b> (${escapeTelegramHtml(formatMethodBadge(ord.currency, ord.network))})`,
    `💳 ${escapeTelegramHtml(payState)}`,
    `🚚 ${escapeTelegramHtml(fulfState)}`,
    ord.supplierOrderCode
      ? `🏷 Supplier: <code>${escapeTelegramHtml(ord.supplierOrderCode)}</code>`
      : null,
  ];

  if (ord.paymentStatus === "pending" && ord.network !== "WALLET") {
    lines.push("");
    lines.push(
      `💵 Send: <code>${escapeTelegramHtml(ord.payAmount)}</code> <b>${escapeTelegramHtml(ord.currency)}</b>`
    );
    lines.push(`📬 Address: <code>${escapeTelegramHtml(ord.payAddress)}</code>`);
  }

  if (ord.fulfillmentStatus === "fulfilled" && ord.deliveredPayload) {
    lines.push("");
    lines.push(
      `<pre>${escapeTelegramHtml(ord.deliveredPayload.slice(0, 1500))}</pre>`
    );
  }

  const rows: InlineKeyboardButton[][] = [];
  if (ord.fulfillmentStatus === "fulfilled" && ord.deliveredPayload) {
    rows.push([{ text: d.btnRevealCode, callback_data: `ov:${ord.id}` }]);
  }
  rows.push([{ text: d.btnCheckStatus, callback_data: `or:${ord.id}` }]);

  if (
    getActivePaymentProviderName() === "sandbox" &&
    ord.paymentProvider === "sandbox" &&
    ord.paymentStatus === "pending"
  ) {
    rows.push([{ text: d.btnSimPaid, callback_data: `os:${ord.id}` }]);
  }

  const checkoutUrl = `${getPublicAppUrl()}/${params.locale}/checkout/${ord.id}`;
  if (isPublicButtonUrl(checkoutUrl)) {
    rows.push([{ text: d.btnOpenCheckout, url: checkoutUrl }]);
  }

  rows.push([
    { text: d.btnOrders, callback_data: "m:ords" },
    { text: d.btnBackHome, callback_data: "m:home" },
  ]);

  return sendOrEdit(
    params.chatId,
    params.messageId,
    lines.filter((l) => l !== null).join("\n"),
    { inline_keyboard: rows },
    params.opts
  );
}

async function renderWalletView(params: {
  chatId: number | string;
  messageId?: number;
  userId: string;
  locale: BotLocale;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  const summary = await getUserWalletSummary(params.userId);
  const lines: string[] = [
    d.walletTitle,
    ``,
    d.walletBalanceLine(
      escapeTelegramHtml(formatPriceUsdt(summary.balanceCents))
    ),
    ``,
    `<b>${escapeTelegramHtml(d.walletRecentTitle)}</b>`,
  ];

  if (summary.transactions.length === 0) {
    lines.push(`<i>${escapeTelegramHtml(d.walletNoTx)}</i>`);
  } else {
    for (const tx of summary.transactions.slice(0, 5)) {
      const sign = tx.amountCents > 0 ? "+" : "-";
      const amt = formatPriceUsdt(Math.abs(tx.amountCents));
      const note = tx.note ? ` · ${escapeTelegramHtml(tx.note.slice(0, 42))}` : "";
      lines.push(`• ${sign}${escapeTelegramHtml(amt)}${note}`);
    }
  }

  const rows: InlineKeyboardButton[][] = [
    [
      { text: d.btnTopupUsdt, callback_data: "wt:start" },
      { text: d.btnRefresh, callback_data: "m:wlt" },
    ],
    [{ text: d.btnBackHome, callback_data: "m:home" }],
  ];

  return sendOrEdit(
    params.chatId,
    params.messageId,
    lines.join("\n"),
    { inline_keyboard: rows },
    params.opts
  );
}

async function renderOrdersList(params: {
  chatId: number | string;
  messageId?: number;
  userId: string;
  locale: BotLocale;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  const rowsData = await db
    .select({
      order: orders,
      titleEn: products.titleEn,
      titlePt: products.titlePt,
    })
    .from(orders)
    .innerJoin(products, eq(orders.productId, products.id))
    .where(eq(orders.userId, params.userId))
    .orderBy(desc(orders.createdAt))
    .limit(ORDERS_PAGE_SIZE);

  if (rowsData.length === 0) {
    return sendOrEdit(
      params.chatId,
      params.messageId,
      `${d.ordersTitle}\n\n${escapeTelegramHtml(d.ordersEmpty)}`,
      {
        inline_keyboard: [
          [{ text: d.btnBrowseShop, callback_data: "m:shop" }],
          [{ text: d.btnBackHome, callback_data: "m:home" }],
        ],
      },
      params.opts
    );
  }

  const lines = [d.ordersTitle, ""];
  const buttons: InlineKeyboardButton[][] = [];

  for (const r of rowsData) {
    const title = cleanProductTitle(
      params.locale === "pt-BR" ? r.titlePt : r.titleEn
    );
    const shortTitle = title.length > 26 ? `${title.slice(0, 23)}...` : title;
    const statusIcon =
      r.order.fulfillmentStatus === "fulfilled"
        ? "✅"
        : r.order.paymentStatus === "expired" || r.order.paymentStatus === "failed"
          ? "❌"
          : "⏳";
    const price = formatPriceUsdt(r.order.totalPriceCents);

    lines.push(
      `${statusIcon} <code>${escapeTelegramHtml(r.order.orderNumber)}</code> · ${escapeTelegramHtml(shortTitle)} · <b>${escapeTelegramHtml(price)}</b>`
    );
    buttons.push([
      {
        text: `${statusIcon} ${r.order.orderNumber} — ${price}`,
        callback_data: `o:${r.order.id}`,
      },
    ]);
  }

  buttons.push([
    { text: d.btnRefresh, callback_data: "m:ords" },
    { text: d.btnBackHome, callback_data: "m:home" },
  ]);

  return sendOrEdit(
    params.chatId,
    params.messageId,
    lines.join("\n"),
    { inline_keyboard: buttons },
    params.opts
  );
}

async function renderAdminDashboard(params: {
  chatId: number | string;
  messageId?: number;
  locale: BotLocale;
  forceBalance?: boolean;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  const [config, statsRows, pendingRows] = await Promise.all([
    getCatalogFeedConfig(),
    db
      .select({
        active: sql<number>`coalesce(sum(case when ${products.active} then 1 else 0 end), 0)::int`,
        total: sql<number>`count(*)::int`,
      })
      .from(products),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(orders)
      .where(eq(orders.fulfillmentStatus, "manual_pending")),
  ]);

  const keyInfo = resolveCanbosoKey(config);
  let balanceLine = "Canboso Balance: not configured";
  if (keyInfo.key) {
    try {
      const bal = await fetchCanbosoBalance(keyInfo.key, {
        force: params.forceBalance,
      });
      const thresholdCents =
        config?.lowBalanceThresholdCents ?? DEFAULT_LOW_BALANCE_THRESHOLD_CENTS;
      const isLow =
        bal.currency === "USD" &&
        thresholdCents > 0 &&
        Math.round(bal.balance * 100) <= thresholdCents;
      balanceLine = `${isLow ? "⚠️" : "💵"} Canboso Balance: <b>$${bal.balance.toFixed(2)} ${bal.currency}</b> (alert ≤ $${(thresholdCents / 100).toFixed(2)})`;
    } catch (err) {
      balanceLine = `⚠️ Canboso Balance: ${escapeTelegramHtml(err instanceof Error ? err.message : "unavailable")}`;
    }
  }

  const lines = [
    d.adminTitle,
    ``,
    balanceLine,
    `📦 Pending manual queue: <b>${pendingRows[0]?.count ?? 0}</b>`,
    `🛍 Catalog: <b>${statsRows[0]?.active ?? 0}</b> active / ${statsRows[0]?.total ?? 0} total`,
    `📈 Markup: <b>${config?.markupPercent ?? 35}%</b> (min $${((config?.minProfitCents ?? 50) / 100).toFixed(2)})`,
  ];

  const rows: InlineKeyboardButton[][] = [
    [
      { text: d.btnAdminRefresh, callback_data: "a:ref" },
      { text: d.btnAdminSync, callback_data: "a:sync" },
    ],
    [{ text: d.btnAdminQueue, callback_data: "a:q" }],
  ];

  const adminUrl = `${getPublicAppUrl()}/${params.locale}/admin`;
  if (isPublicButtonUrl(adminUrl)) {
    rows.push([{ text: "🌐 Open Web Admin", url: adminUrl }]);
  }
  rows.push([{ text: d.btnBackHome, callback_data: "m:home" }]);

  return sendOrEdit(
    params.chatId,
    params.messageId,
    lines.join("\n"),
    { inline_keyboard: rows },
    params.opts
  );
}

async function renderAdminQueue(params: {
  chatId: number | string;
  messageId?: number;
  locale: BotLocale;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  const pending = await db
    .select({
      order: orders,
      titleEn: products.titleEn,
    })
    .from(orders)
    .innerJoin(products, eq(orders.productId, products.id))
    .where(eq(orders.fulfillmentStatus, "manual_pending"))
    .orderBy(desc(orders.createdAt))
    .limit(5);

  if (pending.length === 0) {
    return sendOrEdit(
      params.chatId,
      params.messageId,
      `${d.adminPendingTitle}\n\n${d.adminNoPending}`,
      {
        inline_keyboard: [
          [{ text: d.btnBack, callback_data: "m:adm" }],
        ],
      },
      params.opts
    );
  }

  const lines = [d.adminPendingTitle, ""];
  const rows: InlineKeyboardButton[][] = [];

  for (const r of pending) {
    const o = r.order;
    lines.push(
      `• <code>${escapeTelegramHtml(o.orderNumber)}</code> — ${escapeTelegramHtml(r.titleEn.slice(0, 32))} (x${o.quantity}) · <b>${formatPriceUsdt(o.totalPriceCents)}</b>`
    );
    if (o.supplierProvider === "canboso") {
      lines.push(
        `  Canboso: ${o.supplierOrderCode ? `<code>${escapeTelegramHtml(o.supplierOrderCode)}</code>` : escapeTelegramHtml(o.supplierOrderStatus ?? "queued")}${o.supplierError ? ` · ⚠️ ${escapeTelegramHtml(o.supplierError.slice(0, 70))}` : ""}`
      );
      if (!o.supplierOrderCode) {
        rows.push([
          {
            text: `${d.btnAdminRetry} (${o.orderNumber})`,
            callback_data: `a:rp:${o.id}`,
          },
        ]);
      } else {
        rows.push([
          {
            text: `${d.btnAdminCheckSupplier} (${o.orderNumber})`,
            callback_data: `a:so:${o.id}`,
          },
        ]);
      }
    }
  }

  rows.push([
    { text: d.btnRefresh, callback_data: "a:q" },
    { text: d.btnBack, callback_data: "m:adm" },
  ]);

  return sendOrEdit(
    params.chatId,
    params.messageId,
    lines.join("\n"),
    { inline_keyboard: rows },
    params.opts
  );
}

async function handleWalletPaymentExecution(params: {
  chatId: number | string;
  messageId?: number;
  telegramId: string;
  userId: string;
  dbEmail: string;
  contactEmail: string | null;
  locale: BotLocale;
  state: TelegramBotSessionState;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  if (!params.state.productId) {
    return sendOrEdit(
      params.chatId,
      params.messageId,
      d.sessionExpired,
      { inline_keyboard: [[{ text: d.btnBrowseShop, callback_data: "m:shop" }]] },
      params.opts
    );
  }

  const email =
    getRealEmail(params.dbEmail, params.contactEmail) ?? params.dbEmail;

  try {
    const res = await createAndPayOrderWithWallet({
      userId: params.userId,
      customerEmail: email,
      productId: params.state.productId,
      quantity: params.state.quantity ?? 1,
      supplierInputs:
        params.state.targetEmail ||
        params.state.slotMonths ||
        params.state.customerAccounts
          ? {
              customerEmail: params.state.targetEmail,
              slotMonths: params.state.slotMonths,
              customerAccounts: params.state.customerAccounts,
            }
          : undefined,
    });

    await resetBotWizard(params.telegramId);
    const ord = res.order;

    const lines: string[] = [
      ord.fulfillmentStatus === "fulfilled"
        ? d.orderDeliveredTitle(escapeTelegramHtml(ord.orderNumber))
        : d.orderPaidWaiting(escapeTelegramHtml(ord.orderNumber)),
      ``,
      d.remainingBalance(escapeTelegramHtml(formatPriceUsdt(res.balanceAfterCents))),
    ];

    if (ord.fulfillmentStatus === "fulfilled" && ord.deliveredPayload) {
      lines.push("");
      lines.push(`<pre>${escapeTelegramHtml(ord.deliveredPayload.slice(0, 1500))}</pre>`);
    }

    const rows: InlineKeyboardButton[][] = [
      [{ text: d.btnCheckStatus, callback_data: `o:${ord.id}` }],
      [
        { text: d.btnOrders, callback_data: "m:ords" },
        { text: d.btnBackHome, callback_data: "m:home" },
      ],
    ];

    return sendOrEdit(
      params.chatId,
      params.messageId,
      lines.join("\n"),
      { inline_keyboard: rows },
      params.opts
    );
  } catch (err) {
    const msg =
      err instanceof WalletError
        ? err.message
        : "Could not complete wallet payment";
    return sendOrEdit(
      params.chatId,
      params.messageId,
      `⚠️ ${escapeTelegramHtml(msg)}`,
      {
        inline_keyboard: [
          [{ text: d.btnWallet, callback_data: "m:wlt" }],
          [{ text: d.btnBackHome, callback_data: "m:home" }],
        ],
      },
      params.opts
    );
  }
}

async function handleCryptoPaymentExecution(params: {
  chatId: number | string;
  telegramId: string;
  userId: string;
  dbEmail: string;
  contactEmail: string | null;
  locale: BotLocale;
  paymentMethodId?: string;
  network?: UsdtNetwork;
  state: TelegramBotSessionState;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  if (!params.state.productId) {
    return tgSendMessage(
      params.chatId,
      d.sessionExpired,
      {
        reply_markup: {
          inline_keyboard: [[{ text: d.btnBrowseShop, callback_data: "m:shop" }]],
        },
      },
      params.opts
    );
  }

  const email =
    getRealEmail(params.dbEmail, params.contactEmail) ?? params.dbEmail;

  try {
    const product = await getProductByIdWithStock(params.state.productId);
    const title = product
      ? getProductLocalizedTitle(product, params.locale)
      : "GrenShop Item";

    const { order } = await createCryptoOrder({
      productId: params.state.productId,
      quantity: params.state.quantity ?? 1,
      paymentMethodId: params.paymentMethodId,
      network: params.network,
      customerEmail: email,
      userId: params.userId,
      supplierInputs:
        params.state.targetEmail ||
        params.state.slotMonths ||
        params.state.customerAccounts
          ? {
              customerEmail: params.state.targetEmail,
              slotMonths: params.state.slotMonths,
              customerAccounts: params.state.customerAccounts,
            }
          : undefined,
    });

    await resetBotWizard(params.telegramId);

    const expiresMinutes = Math.max(
      1,
      Math.round((order.expiresAt.getTime() - Date.now()) / 60_000)
    );
    const caption = d.cryptoInvoiceCaption({
      orderNumber: escapeTelegramHtml(order.orderNumber),
      title: escapeTelegramHtml(title),
      payAmount: escapeTelegramHtml(order.payAmount),
      currency: escapeTelegramHtml(order.currency),
      network: escapeTelegramHtml(formatNetworkDisplay(order.network)),
      payAddress: escapeTelegramHtml(order.payAddress),
      expiresMinutes,
    });

    const rows: InlineKeyboardButton[][] = [
      [{ text: d.btnCheckStatus, callback_data: `or:${order.id}` }],
    ];
    if (
      getActivePaymentProviderName() === "sandbox" &&
      order.paymentProvider === "sandbox"
    ) {
      rows.push([{ text: d.btnSimPaid, callback_data: `os:${order.id}` }]);
    }
    const checkoutUrl = `${getPublicAppUrl()}/${params.locale}/checkout/${order.id}`;
    if (isPublicButtonUrl(checkoutUrl)) {
      rows.push([{ text: d.btnOpenCheckout, url: checkoutUrl }]);
    }
    rows.push([{ text: d.btnBackHome, callback_data: "m:home" }]);

    const qrPng = await QRCode.toBuffer(order.payAddress, {
      type: "png",
      width: 320,
      margin: 2,
      color: { dark: "#111827", light: "#FFFFFF" },
    });

    const photoRes = await tgSendPhotoBuffer(
      params.chatId,
      qrPng,
      `invoice-${order.orderNumber}.png`,
      caption,
      { inline_keyboard: rows },
      params.opts
    );

    if (!photoRes.ok) {
      await tgSendMessage(
        params.chatId,
        caption,
        { reply_markup: { inline_keyboard: rows } },
        params.opts
      );
    }
  } catch (err) {
    const msg =
      err instanceof OrderCreationError || err instanceof WalletError
        ? err.message
        : "Failed to create crypto invoice";
    await tgSendMessage(
      params.chatId,
      `⚠️ ${escapeTelegramHtml(msg)}`,
      {
        reply_markup: {
          inline_keyboard: [[{ text: d.btnBackHome, callback_data: "m:home" }]],
        },
      },
      params.opts
    );
  }
}

async function handleTopupExecution(params: {
  chatId: number | string;
  telegramId: string;
  userId: string;
  dbEmail: string;
  locale: BotLocale;
  amountCents: number;
  paymentMethodId?: string;
  network?: UsdtNetwork;
  opts?: TelegramApiOptions;
}) {
  const d = getBotDict(params.locale);
  try {
    const topup = await createWalletTopup({
      userId: params.userId,
      amountCents: params.amountCents,
      paymentMethodId: params.paymentMethodId,
      network: params.network,
      customerEmail: params.dbEmail,
    });
    await resetBotWizard(params.telegramId);

    const expiresMinutes = Math.max(
      1,
      Math.round((topup.expiresAt.getTime() - Date.now()) / 60_000)
    );
    const caption = d.topupInvoiceCaption({
      ref: escapeTelegramHtml(topup.referenceNumber),
      payAmount: escapeTelegramHtml(topup.payAmount),
      currency: escapeTelegramHtml(topup.currency),
      network: escapeTelegramHtml(formatNetworkDisplay(topup.network)),
      payAddress: escapeTelegramHtml(topup.payAddress),
      expiresMinutes,
    });

    const rows: InlineKeyboardButton[][] = [
      [{ text: d.btnCheckStatus, callback_data: `wt:chk:${topup.id}` }],
    ];
    if (
      getActivePaymentProviderName() === "sandbox" &&
      topup.paymentProvider === "sandbox"
    ) {
      rows.push([{ text: d.btnSimPaid, callback_data: `wt:sim:${topup.id}` }]);
    }
    rows.push([
      { text: d.btnWallet, callback_data: "m:wlt" },
      { text: d.btnBackHome, callback_data: "m:home" },
    ]);

    const qrPng = await QRCode.toBuffer(topup.payAddress, {
      type: "png",
      width: 320,
      margin: 2,
      color: { dark: "#111827", light: "#FFFFFF" },
    });

    const photoRes = await tgSendPhotoBuffer(
      params.chatId,
      qrPng,
      `topup-${topup.referenceNumber}.png`,
      caption,
      { inline_keyboard: rows },
      params.opts
    );

    if (!photoRes.ok) {
      await tgSendMessage(
        params.chatId,
        caption,
        { reply_markup: { inline_keyboard: rows } },
        params.opts
      );
    }
  } catch (err) {
    const msg =
      err instanceof WalletError ? err.message : "Failed to create top-up";
    await tgSendMessage(
      params.chatId,
      `⚠️ ${escapeTelegramHtml(msg)}`,
      {
        reply_markup: {
          inline_keyboard: [[{ text: d.btnWallet, callback_data: "m:wlt" }]],
        },
      },
      params.opts
    );
  }
}

async function handleTextMessage(
  tgUser: TelegramUser,
  chatId: number,
  rawText: string,
  opts?: TelegramApiOptions
) {
  const [dbUser, session, botConfig] = await Promise.all([
    ensureTelegramUser(tgUser),
    getBotSession(String(tgUser.id), tgUser.language_code),
    getTelegramBotConfig(),
  ]);
  const locale = normalizeBotLocale(session.locale, botConfig.defaultLocale);
  const d = getBotDict(locale);
  const text = rawText.trim();
  const replyAction = matchReplyButton(text);
  const telegramId = String(tgUser.id);
  const isAdmin =
    dbUser.role === "admin" ||
    isAdminTelegramId(telegramId) ||
    botConfig.effectiveAdminTelegramIds.includes(telegramId);

  if (!botConfig.botEnabled && !isAdmin) {
    return sendMaintenanceReply(chatId, locale, botConfig, opts);
  }

  const dropStart = text.match(/^\/start(?:@[\w]+)?\s+drop_([\w-]+)$/);
  if (dropStart) return handleDropClaim(dropStart[1], tgUser.id, chatId, locale, opts);

  const keepsAccountAccess =
    ["/wallet", "/orders", "/help", "/lang", "/alerts", "/cancel"].includes(text) ||
    replyAction === "wallet" || replyAction === "orders" ||
    replyAction === "support" || replyAction === "lang" ||
    (session.step === "await_topup_amount" && !text.startsWith("/") && !replyAction);
  if (!isAdmin && !keepsAccountAccess && await showRequiredChannels(tgUser.id, chatId, locale, botConfig, opts)) {
    return;
  }

  // /start [deep_link]
  if (text.startsWith("/start")) {
    await resetBotWizard(telegramId);
    const payload = text.slice(6).trim();
    if (payload === "shop") {
      return renderCollectionsMenu({ chatId, locale, opts });
    }
    if (payload.startsWith("p_")) {
      const prod = await getProductByIdWithStock(payload.slice(2));
      if (prod) {
        return renderProductDetail({
          chatId,
          telegramId,
          locale,
          product: prod,
          opts,
        });
      }
    } else if (payload.startsWith("s_")) {
      const prod = await getProductBySlugWithStock(payload.slice(2));
      if (prod) {
        return renderProductDetail({
          chatId,
          telegramId,
          locale,
          product: prod,
          opts,
        });
      }
    }
    return renderHome({
      chatId,
      telegramId,
      userId: dbUser.id,
      locale,
      stockAlertsOptIn: session.stockAlertsOptIn,
      sendReplyKeyboard: true,
      opts,
    });
  }

  if (text === "/cancel") {
    await resetBotWizard(telegramId);
    await tgSendMessage(
      chatId,
      d.cancelledMsg,
      { reply_markup: buildReplyKeyboard(locale) },
      opts
    );
    return renderHome({
      chatId,
      telegramId,
      userId: dbUser.id,
      locale,
      stockAlertsOptIn: session.stockAlertsOptIn,
      opts,
    });
  }

  if (text === "/shop" || replyAction === "shop") {
    await resetBotWizard(telegramId);
    return renderCollectionsMenu({ chatId, locale, opts });
  }

  if (text.startsWith("/search") || replyAction === "search") {
    const inlineQuery = text.startsWith("/search")
      ? text.slice(7).trim()
      : "";
    if (inlineQuery) {
      await updateBotSession(telegramId, {
        step: "idle",
        state: { searchQuery: inlineQuery },
      });
      const results = await listProductsWithStock({ q: inlineQuery });
      if (results.length === 0) {
        await updateBotSession(telegramId, { step: "await_search" });
        return tgSendMessage(
          chatId,
          d.searchEmpty(escapeTelegramHtml(inlineQuery)),
          {
            reply_markup: {
              inline_keyboard: [[{ text: d.btnCancel, callback_data: "bx" }]],
            },
          },
          opts
        );
      }
      return renderProductList({
        chatId,
        locale,
        title: d.searchTitle(escapeTelegramHtml(inlineQuery), results.length),
        items: results,
        page: 1,
        pageCallbackPrefix: "srp",
        backCallback: "m:shop",
        opts,
      });
    }
    await updateBotSession(telegramId, { step: "await_search" });
    return tgSendMessage(
      chatId,
      d.searchPrompt,
      {
        reply_markup: {
          inline_keyboard: [[{ text: d.btnCancel, callback_data: "bx" }]],
        },
      },
      opts
    );
  }

  if (text === "/wallet" || replyAction === "wallet") {
    await resetBotWizard(telegramId);
    return renderWalletView({ chatId, userId: dbUser.id, locale, opts });
  }

  if (text === "/orders" || replyAction === "orders") {
    await resetBotWizard(telegramId);
    return renderOrdersList({ chatId, userId: dbUser.id, locale, opts });
  }

  if (text === "/lang" || replyAction === "lang") {
    return tgSendMessage(
      chatId,
      d.langPrompt,
      {
        reply_markup: {
          inline_keyboard: buildLanguageKeyboard(locale, d.btnBackHome),
        },
      },
      opts
    );
  }

  if (text === "/alerts") {
    const enabled = session.stockAlertsOptIn;
    return tgSendMessage(
      chatId,
      d.alertsStatusText(enabled),
      {
        reply_markup: {
          inline_keyboard: [
            [
              enabled
                ? { text: d.btnAlertsOff, callback_data: "sa:off" }
                : { text: d.btnAlertsOn, callback_data: "sa:on" },
            ],
            [{ text: d.btnBackHome, callback_data: "m:home" }],
          ],
        },
      },
      opts
    );
  }

  if (text === "/help" || replyAction === "support") {
    const supportUsername = botConfig.supportUsername;
    return tgSendMessage(
      chatId,
      d.helpText(
        escapeTelegramHtml(getPublicAppUrl()),
        escapeTelegramHtml(supportUsername)
      ),
      {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: d.btnContactSupport(supportUsername),
                url: `https://t.me/${supportUsername}`,
              },
            ],
            [{ text: d.btnBackHome, callback_data: "m:home" }],
          ],
        },
      },
      opts
    );
  }

  if (text === "/admin") {
    if (!isAdmin) {
      return tgSendMessage(chatId, d.adminDenied, undefined, opts);
    }
    return renderAdminDashboard({ chatId, locale, opts });
  }

  // Handle stateful wizard text steps
  if (session.step === "await_search") {
    const query = text.slice(0, 80);
    const results = await listProductsWithStock({ q: query });
    if (results.length === 0) {
      return tgSendMessage(
        chatId,
        d.searchEmpty(escapeTelegramHtml(query)),
        {
          reply_markup: {
            inline_keyboard: [[{ text: d.btnCancel, callback_data: "bx" }]],
          },
        },
        opts
      );
    }
    await updateBotSession(telegramId, {
      step: "idle",
      state: { searchQuery: query },
    });
    return renderProductList({
      chatId,
      locale,
      title: d.searchTitle(escapeTelegramHtml(query), results.length),
      items: results,
      page: 1,
      pageCallbackPrefix: "srp",
      backCallback: "m:shop",
      opts,
    });
  }

  if (session.step === "await_target_email") {
    const trimmed = text.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return tgSendMessage(
        chatId,
        d.invalidEmail,
        {
          reply_markup: {
            inline_keyboard: [[{ text: d.btnCancel, callback_data: "bx" }]],
          },
        },
        opts
      );
    }

    const productId = session.state.productId;
    const product = productId ? await getProductByIdWithStock(productId) : null;
    if (!product) {
      await resetBotWizard(telegramId);
      return tgSendMessage(chatId, d.sessionExpired, undefined, opts);
    }

    await updateBotSession(telegramId, {
      contactEmail: trimmed,
      state: { ...session.state, targetEmail: trimmed },
    });

    return advanceCheckoutWizard({
      chatId,
      telegramId,
      userId: dbUser.id,
      dbEmail: dbUser.email,
      contactEmail: trimmed,
      locale,
      product,
      state: { ...session.state, targetEmail: trimmed },
      opts,
    });
  }

  if (session.step === "await_upgrade_accounts") {
    const qty = session.state.quantity ?? 1;
    const parts = text
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (parts.length !== qty) {
      return tgSendMessage(
        chatId,
        d.invalidAccountsCount(qty),
        {
          reply_markup: {
            inline_keyboard: [[{ text: d.btnCancel, callback_data: "bx" }]],
          },
        },
        opts
      );
    }

    const unique = new Set(parts.map((a) => a.toLowerCase()));
    if (unique.size !== parts.length) {
      return tgSendMessage(
        chatId,
        d.duplicateAccounts,
        {
          reply_markup: {
            inline_keyboard: [[{ text: d.btnCancel, callback_data: "bx" }]],
          },
        },
        opts
      );
    }

    const productId = session.state.productId;
    const product = productId ? await getProductByIdWithStock(productId) : null;
    if (!product) {
      await resetBotWizard(telegramId);
      return tgSendMessage(chatId, d.sessionExpired, undefined, opts);
    }

    const nextState = { ...session.state, customerAccounts: parts };
    return advanceCheckoutWizard({
      chatId,
      telegramId,
      userId: dbUser.id,
      dbEmail: dbUser.email,
      contactEmail: session.contactEmail,
      locale,
      product,
      state: nextState,
      opts,
    });
  }

  if (session.step === "await_topup_amount") {
    const numeric = Number(text.replace(",", "."));
    if (!Number.isFinite(numeric) || numeric < 1 || numeric > 10_000) {
      return tgSendMessage(
        chatId,
        d.invalidTopupAmount,
        {
          reply_markup: {
            inline_keyboard: [[{ text: d.btnCancel, callback_data: "bx" }]],
          },
        },
        opts
      );
    }
    const amountCents = Math.round(numeric * 100);
    const enabledMethods = await listEnabledPaymentMethods();
    if (enabledMethods.length === 0) {
      await resetBotWizard(telegramId);
      return tgSendMessage(
        chatId,
        d.noCryptoMethodsMsg,
        {
          reply_markup: {
            inline_keyboard: [[{ text: d.btnBackHome, callback_data: "m:home" }]],
          },
        },
        opts
      );
    }

    await updateBotSession(telegramId, {
      step: "await_topup_network",
      state: { topupAmountCents: amountCents },
    });

    return tgSendMessage(
      chatId,
      d.topupNetworkPrompt(escapeTelegramHtml(formatPriceUsdt(amountCents))),
      {
        reply_markup: {
          inline_keyboard: buildPaymentMethodKeyboard(
            enabledMethods,
            "wt:pm",
            d.btnCancel
          ),
        },
      },
      opts
    );
  }

  // Fallback: render home menu
  return renderHome({
    chatId,
    telegramId,
    userId: dbUser.id,
    locale,
    stockAlertsOptIn: session.stockAlertsOptIn,
    sendReplyKeyboard: true,
    opts,
  });
}

async function handleCallbackQuery(
  update: TelegramUpdate,
  opts?: TelegramApiOptions
) {
  const cb = update.callback_query;
  if (!cb || !cb.message) return;

  const chatId = cb.message.chat.id;
  const messageId = cb.message.message_id;
  const data = cb.data ?? "";
  const telegramId = String(cb.from.id);

  // Acknowledge callback immediately to clear Telegram's loading spinner
  // (restock notify / alert-toggle handlers answer with a custom toast below)
  if (
    !data.startsWith("rn:") &&
    !data.startsWith("ru:") &&
    data !== "sa:on" &&
    data !== "sa:off"
  ) {
    await tgAnswerCallbackQuery(cb.id, undefined, false, opts);
  }

  const [dbUser, session, botConfig] = await Promise.all([
    ensureTelegramUser(cb.from),
    getBotSession(telegramId, cb.from.language_code),
    getTelegramBotConfig(),
  ]);
  const locale = normalizeBotLocale(session.locale, botConfig.defaultLocale);
  const d = getBotDict(locale);
  const isAdmin =
    dbUser.role === "admin" ||
    isAdminTelegramId(telegramId) ||
    botConfig.effectiveAdminTelegramIds.includes(telegramId);

  if (!botConfig.botEnabled && !isAdmin) {
    return sendMaintenanceReply(chatId, locale, botConfig, opts);
  }

  if (data.startsWith("drop:")) {
    if (cb.message.chat.type !== "private") return;
    return handleDropClaim(data.slice(5), cb.from.id, chatId, locale, opts);
  }

  const keepsAccountAccess = /^(?:wt:|o:|or:|ov:|os:|lg:|ru:|sa:)/.test(data) ||
    ["m:wlt", "m:ords", "m:lang", "m:help", "bx"].includes(data);
  if (!isAdmin && !keepsAccountAccess && await showRequiredChannels(
    cb.from.id, chatId, locale, botConfig, opts, data === "join:check" ? messageId : undefined
  )) {
    if (data.startsWith("rn:")) await tgAnswerCallbackQuery(cb.id, undefined, false, opts);
    return;
  }

  // Navigation menus
  if (data === "m:home" || data === "bx" || data === "join:check") {
    await resetBotWizard(telegramId);
    return renderHome({
      chatId,
      messageId,
      telegramId,
      userId: dbUser.id,
      locale,
      stockAlertsOptIn: session.stockAlertsOptIn,
      opts,
    });
  }

  if (data === "sa:on" || data === "sa:off") {
    const enabled = data === "sa:on";
    await setUserStockAlertsOptIn(telegramId, enabled);
    const toast = enabled ? d.alertsEnabledToast : d.alertsDisabledToast;
    await tgAnswerCallbackQuery(cb.id, toast, false, opts);

    const msgText = cb.message.text ?? "";
    if (msgText.includes("GrenShop") && msgText.includes("Wallet")) {
      return renderHome({
        chatId,
        messageId,
        telegramId,
        userId: dbUser.id,
        locale,
        stockAlertsOptIn: enabled,
        opts,
      });
    }
    return tgSendMessage(
      chatId,
      d.alertsStatusText(enabled),
      {
        reply_markup: {
          inline_keyboard: [
            [
              enabled
                ? { text: d.btnAlertsOff, callback_data: "sa:off" }
                : { text: d.btnAlertsOn, callback_data: "sa:on" },
            ],
            [{ text: d.btnBackHome, callback_data: "m:home" }],
          ],
        },
      },
      opts
    );
  }

  if (data === "m:shop") {
    return renderCollectionsMenu({ chatId, messageId, locale, opts });
  }

  if (data === "m:feat" || data.startsWith("fp:")) {
    const page = data.startsWith("fp:") ? Number(data.slice(3)) || 1 : 1;
    const all = await listProductsWithStock();
    const featured = all.filter((p) => p.featured);
    const items = featured.length > 0 ? featured : all.slice(0, 24);
    return renderProductList({
      chatId,
      messageId,
      locale,
      title: d.featuredTitle,
      items,
      page,
      pageCallbackPrefix: "fp",
      backCallback: "m:shop",
      opts,
    });
  }

  if (data === "m:srch") {
    await updateBotSession(telegramId, { step: "await_search" });
    return tgSendMessage(
      chatId,
      d.searchPrompt,
      {
        reply_markup: {
          inline_keyboard: [[{ text: d.btnCancel, callback_data: "bx" }]],
        },
      },
      opts
    );
  }

  if (data.startsWith("srp:")) {
    const page = Number(data.slice(4)) || 1;
    const q = session.state.searchQuery ?? "";
    const results = q ? await listProductsWithStock({ q }) : [];
    return renderProductList({
      chatId,
      messageId,
      locale,
      title: d.searchTitle(escapeTelegramHtml(q), results.length),
      items: results,
      page,
      pageCallbackPrefix: "srp",
      backCallback: "m:shop",
      opts,
    });
  }

  if (data === "m:wlt") {
    return renderWalletView({ chatId, messageId, userId: dbUser.id, locale, opts });
  }

  if (data === "m:ords") {
    return renderOrdersList({ chatId, messageId, userId: dbUser.id, locale, opts });
  }

  if (data === "m:lang") {
    return sendOrEdit(
      chatId,
      messageId,
      d.langPrompt,
      {
        inline_keyboard: buildLanguageKeyboard(locale, d.btnBackHome),
      },
      opts
    );
  }

  if (data === "m:help") {
    const supportUsername = botConfig.supportUsername;
    return sendOrEdit(
      chatId,
      messageId,
      d.helpText(
        escapeTelegramHtml(getPublicAppUrl()),
        escapeTelegramHtml(supportUsername)
      ),
      {
        inline_keyboard: [
          [
            {
              text: d.btnContactSupport(supportUsername),
              url: `https://t.me/${supportUsername}`,
            },
          ],
          [{ text: d.btnBackHome, callback_data: "m:home" }],
        ],
      },
      opts
    );
  }

  if (data.startsWith("lg:")) {
    const candidate = data.slice(3);
    if (isBotLocale(candidate)) {
      const nextLocale = candidate;
      await updateBotSession(telegramId, { locale: nextLocale });
      const nextDict = getBotDict(nextLocale);
      await tgSendMessage(
        chatId,
        nextDict.langSaved,
        { reply_markup: buildReplyKeyboard(nextLocale) },
        opts
      );
      return renderHome({
        chatId,
        telegramId,
        userId: dbUser.id,
        locale: nextLocale,
        stockAlertsOptIn: session.stockAlertsOptIn,
        opts,
      });
    }
  }

  // Collections & brand filters
  if (data.startsWith("c:")) {
    const [, col, pageStr] = data.split(":");
    if ((COLLECTION_ORDER as string[]).includes(col)) {
      return renderCollectionProducts({
        chatId,
        messageId,
        locale,
        collection: col as StorefrontCollectionId,
        page: Number(pageStr) || 1,
        opts,
      });
    }
  }

  if (data.startsWith("cb:")) {
    const [, col, brand, pageStr] = data.split(":");
    if ((COLLECTION_ORDER as string[]).includes(col)) {
      return renderCollectionProducts({
        chatId,
        messageId,
        locale,
        collection: col as StorefrontCollectionId,
        brandFilter: brand,
        page: Number(pageStr) || 1,
        opts,
      });
    }
  }

  // Product detail & sibling plans
  if (data.startsWith("p:")) {
    const prod = await getProductByIdWithStock(data.slice(2));
    if (!prod) {
      return sendOrEdit(
        chatId,
        messageId,
        d.productNotFound,
        { inline_keyboard: [[{ text: d.btnBrowseShop, callback_data: "m:shop" }]] },
        opts
      );
    }
    return renderProductDetail({
      chatId,
      messageId,
      telegramId,
      locale,
      product: prod,
      opts,
    });
  }

  if (data.startsWith("rn:") || data.startsWith("ru:")) {
    const isSubscribe = data.startsWith("rn:");
    const productId = data.slice(3);
    const prod = await getProductByIdWithStock(productId);
    if (!prod) {
      await tgAnswerCallbackQuery(cb.id, d.productNotFound, false, opts);
      return;
    }
    if (isSubscribe) {
      await subscribeToRestock(telegramId, prod.id, locale);
      await tgAnswerCallbackQuery(cb.id, d.notifySubscribedToast, false, opts);
    } else {
      await unsubscribeFromRestock(telegramId, prod.id);
      await tgAnswerCallbackQuery(
        cb.id,
        d.notifyUnsubscribedToast,
        false,
        opts
      );
    }
    return renderProductDetail({
      chatId,
      messageId,
      telegramId,
      locale,
      product: prod,
      opts,
    });
  }

  if (data.startsWith("ps:") || data.startsWith("psp:")) {
    const isPaged = data.startsWith("psp:");
    const parts = data.split(":");
    const prodId = parts[1] ?? "";
    const page = isPaged ? Number(parts[2]) || 1 : 1;
    const prod = await getProductByIdWithStock(prodId);
    if (!prod) {
      return sendOrEdit(
        chatId,
        messageId,
        d.productNotFound,
        { inline_keyboard: [[{ text: d.btnBrowseShop, callback_data: "m:shop" }]] },
        opts
      );
    }
    const meta = classifyProduct(prod);
    const siblings = await listSiblingProductsByBrand(prod);
    return renderProductList({
      chatId,
      messageId,
      locale,
      title: d.siblingPlansTitle(escapeTelegramHtml(meta.brandLabel)),
      items: siblings,
      page,
      pageCallbackPrefix: `psp:${prod.id}`,
      backCallback: `p:${prod.id}`,
      opts,
    });
  }

  // Buy flow start
  if (data.startsWith("b:")) {
    const prod = await getProductByIdWithStock(data.slice(2));
    if (!prod) {
      return sendOrEdit(
        chatId,
        messageId,
        d.productNotFound,
        { inline_keyboard: [[{ text: d.btnBrowseShop, callback_data: "m:shop" }]] },
        opts
      );
    }
    if (prod.availableStock !== null && prod.availableStock <= 0) {
      return sendOrEdit(
        chatId,
        messageId,
        d.productOutOfStock,
        { inline_keyboard: [[{ text: d.btnBack, callback_data: `p:${prod.id}` }]] },
        opts
      );
    }
    return advanceCheckoutWizard({
      chatId,
      messageId,
      telegramId,
      userId: dbUser.id,
      dbEmail: dbUser.email,
      contactEmail: session.contactEmail,
      locale,
      product: prod,
      state: { productId: prod.id },
      opts,
    });
  }

  if (data.startsWith("bq:") || data.startsWith("bm:") || data === "be:use") {
    const prod = session.state.productId
      ? await getProductByIdWithStock(session.state.productId)
      : null;
    if (!prod) {
      await resetBotWizard(telegramId);
      return sendOrEdit(
        chatId,
        messageId,
        d.sessionExpired,
        { inline_keyboard: [[{ text: d.btnBrowseShop, callback_data: "m:shop" }]] },
        opts
      );
    }

    const nextState: TelegramBotSessionState = { ...session.state };
    if (data.startsWith("bq:")) {
      nextState.quantity = Math.max(1, Math.min(10, Number(data.slice(3)) || 1));
    } else if (data.startsWith("bm:")) {
      nextState.slotMonths = Math.max(1, Number(data.slice(3)) || 1);
    } else if (data === "be:use") {
      const saved = getRealEmail(dbUser.email, session.contactEmail);
      if (saved) nextState.targetEmail = saved;
    }

    return advanceCheckoutWizard({
      chatId,
      messageId,
      telegramId,
      userId: dbUser.id,
      dbEmail: dbUser.email,
      contactEmail: session.contactEmail,
      locale,
      product: prod,
      state: nextState,
      opts,
    });
  }

  if (data === "bp:wlt") {
    return handleWalletPaymentExecution({
      chatId,
      messageId,
      telegramId,
      userId: dbUser.id,
      dbEmail: dbUser.email,
      contactEmail: session.contactEmail,
      locale,
      state: session.state,
      opts,
    });
  }

  if (data === "bp:cry") {
    const prod = session.state.productId
      ? await getProductByIdWithStock(session.state.productId)
      : null;
    if (!prod) {
      return sendOrEdit(
        chatId,
        messageId,
        d.sessionExpired,
        { inline_keyboard: [[{ text: d.btnBrowseShop, callback_data: "m:shop" }]] },
        opts
      );
    }
    const qty = session.state.quantity ?? 1;
    const val = validateOrderSupplierInputs(
      prod,
      qty,
      {
        customerEmail: session.state.targetEmail,
        slotMonths: session.state.slotMonths,
        customerAccounts: session.state.customerAccounts,
      },
      dbUser.email
    );
    const mult = val.ok ? val.priceMultiplier : 1;
    const total = formatPriceUsdt(prod.priceCents * qty * mult);
    const enabledMethods = await listEnabledPaymentMethods();
    if (enabledMethods.length === 0) {
      return sendOrEdit(
        chatId,
        messageId,
        d.noCryptoMethodsMsg,
        {
          inline_keyboard: [[{ text: d.btnBackHome, callback_data: "m:home" }]],
        },
        opts
      );
    }

    return sendOrEdit(
      chatId,
      messageId,
      d.chooseNetworkTitle(escapeTelegramHtml(total)),
      {
        inline_keyboard: buildPaymentMethodKeyboard(
          enabledMethods,
          "bp:pm",
          d.btnCancel
        ),
      },
      opts
    );
  }

  if (data.startsWith("bp:pm:") || data.startsWith("bp:net:")) {
    const isMethodId = data.startsWith("bp:pm:");
    const value = data.slice(isMethodId ? 6 : 7);
    if (!value) return;
    return handleCryptoPaymentExecution({
      chatId,
      telegramId,
      userId: dbUser.id,
      dbEmail: dbUser.email,
      contactEmail: session.contactEmail,
      locale,
      ...(isMethodId ? { paymentMethodId: value } : { network: value }),
      state: session.state,
      opts,
    });
  }

  // Wallet Top-Up wizard
  if (data === "wt:start") {
    await updateBotSession(telegramId, {
      step: "await_topup_amount",
      state: {},
    });
    return tgSendMessage(
      chatId,
      d.topupAmountPrompt,
      {
        reply_markup: {
          inline_keyboard: [
            [
              { text: "$5", callback_data: "wt:amt:5" },
              { text: "$10", callback_data: "wt:amt:10" },
              { text: "$25", callback_data: "wt:amt:25" },
            ],
            [
              { text: "$50", callback_data: "wt:amt:50" },
              { text: "$100", callback_data: "wt:amt:100" },
            ],
            [{ text: d.btnCancel, callback_data: "bx" }],
          ],
        },
      },
      opts
    );
  }

  if (data.startsWith("wt:amt:")) {
    const amountUsd = Number(data.slice(7));
    if (!Number.isFinite(amountUsd) || amountUsd < 1) return;
    const enabledMethods = await listEnabledPaymentMethods();
    if (enabledMethods.length === 0) {
      await resetBotWizard(telegramId);
      return sendOrEdit(
        chatId,
        messageId,
        d.noCryptoMethodsMsg,
        {
          inline_keyboard: [[{ text: d.btnBackHome, callback_data: "m:home" }]],
        },
        opts
      );
    }

    const amountCents = Math.round(amountUsd * 100);
    await updateBotSession(telegramId, {
      step: "await_topup_network",
      state: { topupAmountCents: amountCents },
    });
    return sendOrEdit(
      chatId,
      messageId,
      d.topupNetworkPrompt(escapeTelegramHtml(formatPriceUsdt(amountCents))),
      {
        inline_keyboard: buildPaymentMethodKeyboard(
          enabledMethods,
          "wt:pm",
          d.btnCancel
        ),
      },
      opts
    );
  }

  if (data.startsWith("wt:pm:") || data.startsWith("wt:net:")) {
    const isMethodId = data.startsWith("wt:pm:");
    const value = data.slice(isMethodId ? 6 : 7);
    if (!value || !session.state.topupAmountCents) {
      return tgSendMessage(chatId, d.sessionExpired, undefined, opts);
    }
    return handleTopupExecution({
      chatId,
      telegramId,
      userId: dbUser.id,
      dbEmail: dbUser.email,
      locale,
      amountCents: session.state.topupAmountCents,
      ...(isMethodId ? { paymentMethodId: value } : { network: value }),
      opts,
    });
  }

  if (data.startsWith("wt:chk:") || data.startsWith("wt:sim:")) {
    const isSim = data.startsWith("wt:sim:");
    const topupId = data.slice(7);
    const [topup] = await db
      .select()
      .from(walletTopups)
      .where(
        and(eq(walletTopups.id, topupId), eq(walletTopups.userId, dbUser.id))
      )
      .limit(1);
    if (!topup) return;

    if (
      isSim &&
      getActivePaymentProviderName() === "sandbox" &&
      topup.paymentProvider === "sandbox"
    ) {
      const rawBody = JSON.stringify({
        orderId: topup.id,
        status: "confirmed",
        eventId: `tg_sim_${crypto.randomUUID()}`,
      });
      const sig = signSandboxWebhook(rawBody);
      const sbx = getPaymentProvider("sandbox");
      if (sbx.verifyWebhookSignature(rawBody, { "x-sandbox-sig": sig })) {
        await processWalletTopupWebhookEvent(sbx.parseWebhookEvent(rawBody));
      }
    }

    const [fresh] = await db
      .select()
      .from(walletTopups)
      .where(eq(walletTopups.id, topup.id))
      .limit(1);

    if (fresh && (fresh.status === "confirmed" || fresh.status === "overpaid")) {
      const bal = await getUserWalletBalance(dbUser.id);
      return tgSendMessage(
        chatId,
        d.topupConfirmedMsg(
          escapeTelegramHtml(fresh.referenceNumber),
          escapeTelegramHtml(formatPriceUsdt(bal))
        ),
        {
          reply_markup: {
            inline_keyboard: [
              [{ text: d.btnWallet, callback_data: "m:wlt" }],
              [{ text: d.btnBrowseShop, callback_data: "m:shop" }],
            ],
          },
        },
        opts
      );
    }
    return renderWalletView({ chatId, userId: dbUser.id, locale, opts });
  }

  // Order inspection, refresh, reveal, sandbox simulate
  if (data.startsWith("o:")) {
    return renderOrderDetail({
      chatId,
      messageId,
      userId: dbUser.id,
      isAdmin,
      locale,
      orderId: data.slice(2),
      opts,
    });
  }

  if (data.startsWith("or:")) {
    return renderOrderDetail({
      chatId,
      userId: dbUser.id,
      isAdmin,
      locale,
      orderId: data.slice(3),
      syncSupplier: true,
      opts,
    });
  }

  if (data.startsWith("ov:")) {
    const orderId = data.slice(3);
    const [ord] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    if (!ord || (!isAdmin && ord.userId !== dbUser.id)) {
      return tgSendMessage(chatId, d.orderNotFound, undefined, opts);
    }
    if (!ord.deliveredPayload) {
      return tgSendMessage(chatId, d.noPayloadYet, undefined, opts);
    }
    return tgSendMessage(
      chatId,
      `${d.deliveredPayloadTitle(escapeTelegramHtml(ord.orderNumber))}\n\n<pre>${escapeTelegramHtml(ord.deliveredPayload.slice(0, 3500))}</pre>`,
      {
        reply_markup: {
          inline_keyboard: [[{ text: d.btnOrders, callback_data: "m:ords" }]],
        },
      },
      opts
    );
  }

  if (data.startsWith("os:")) {
    const orderId = data.slice(3);
    const [ord] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    if (!ord || (!isAdmin && ord.userId !== dbUser.id)) {
      return tgSendMessage(chatId, d.orderNotFound, undefined, opts);
    }
    if (
      getActivePaymentProviderName() === "sandbox" &&
      ord.paymentProvider === "sandbox"
    ) {
      const rawBody = JSON.stringify({
        orderId: ord.id,
        status: "confirmed",
        eventId: `tg_sim_${crypto.randomUUID()}`,
      });
      const sig = signSandboxWebhook(rawBody);
      const sbx = getPaymentProvider("sandbox");
      if (sbx.verifyWebhookSignature(rawBody, { "x-sandbox-sig": sig })) {
        await processPaymentWebhookEvent(sbx.parseWebhookEvent(rawBody));
      }
    }
    return renderOrderDetail({
      chatId,
      userId: dbUser.id,
      isAdmin,
      locale,
      orderId: ord.id,
      opts,
    });
  }

  // Admin actions
  if (data === "m:adm" || data.startsWith("a:")) {
    if (!isAdmin) {
      return tgSendMessage(chatId, d.adminDenied, undefined, opts);
    }

    if (data === "m:adm" || data === "a:ref") {
      return renderAdminDashboard({
        chatId,
        messageId,
        locale,
        forceBalance: data === "a:ref",
        opts,
      });
    }

    if (data === "a:sync") {
      try {
        const res = await syncConfiguredCatalogFeed({
          force: true,
          useCanbosoDirect: true,
        });
        await tgSendMessage(
          chatId,
          d.adminSyncDone(res.imported ?? 0, res.deactivated ?? 0),
          undefined,
          opts
        );
      } catch (err) {
        await tgSendMessage(
          chatId,
          `⚠️ ${escapeTelegramHtml(err instanceof Error ? err.message : "Sync failed")}`,
          undefined,
          opts
        );
      }
      return renderAdminDashboard({ chatId, locale, opts });
    }

    if (data === "a:q") {
      return renderAdminQueue({ chatId, messageId, locale, opts });
    }

    if (data.startsWith("a:rp:")) {
      const res = await fulfillCanbosoOrder(data.slice(5), { forceRetry: true });
      await tgSendMessage(
        chatId,
        res.ok
          ? `✅ ${escapeTelegramHtml(res.orderCode ?? "")} (${res.status})`
          : `⚠️ ${escapeTelegramHtml(res.error ?? "Retry failed")}`,
        undefined,
        opts
      );
      return renderAdminQueue({ chatId, locale, opts });
    }

    if (data.startsWith("a:so:")) {
      const res = await syncCanbosoOrderStatus(data.slice(5), { force: true });
      await tgSendMessage(
        chatId,
        res.ok
          ? `ℹ️ Status: ${escapeTelegramHtml(res.status ?? res.fulfillmentStatus ?? "ok")}`
          : `⚠️ ${escapeTelegramHtml(res.error ?? "Check failed")}`,
        undefined,
        opts
      );
      return renderAdminQueue({ chatId, locale, opts });
    }
  }
}

export async function handleTelegramUpdate(
  update: TelegramUpdate,
  options?: TelegramApiOptions
): Promise<void> {
  if (update.callback_query) {
    await handleCallbackQuery(update, options);
    return;
  }

  const msg = update.message;
  if (!msg || !msg.from || msg.from.is_bot || msg.chat.type !== "private") {
    return;
  }

  const text = msg.text?.trim();
  if (!text) return;

  await handleTextMessage(msg.from, msg.chat.id, text, options);
}
