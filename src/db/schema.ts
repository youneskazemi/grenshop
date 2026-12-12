import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
} from "drizzle-orm/pg-core";
import type { AppLocale } from "@/i18n/routing";
import type { RequiredChannel } from "@/lib/telegram/channel-types";
import type { DropVideoMetadata } from "@/lib/telegram/free-drop-types";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").notNull().default("customer"),
  telegramId: text("telegram_id").unique(),
  telegramUsername: text("telegram_username"),
  walletBalanceCents: integer("wallet_balance_cents").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_user_id_idx").on(table.userId)]
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("account_user_id_idx").on(table.userId)]
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)]
);

export type ProductCategory =
  | "gift_cards"
  | "software_licenses"
  | "topup_vouchers";

export type FulfillmentMode = "instant_code" | "manual_queue";

export type CanbosoProductType = "account" | "slot" | "upgrade_account";

export interface SupplierPurchaseRequirements {
  customerEmail?: boolean;
  customerAccounts?: boolean;
  slotMonths?: boolean;
  quantityFixed?: number;
  allowedMonths?: number[];
}

export interface OrderSupplierInputs {
  customerEmail?: string;
  slotMonths?: number;
  customerAccounts?: string[];
}

export const products = pgTable("products", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  category: text("category").$type<ProductCategory>().notNull(),
  titleEn: text("title_en").notNull(),
  titlePt: text("title_pt").notNull(),
  summaryEn: text("summary_en").notNull(),
  summaryPt: text("summary_pt").notNull(),
  descriptionEn: text("description_en").notNull(),
  descriptionPt: text("description_pt").notNull(),
  region: text("region").notNull(),
  denomination: text("denomination").notNull(),
  priceCents: integer("price_cents").notNull(),
  fulfillmentMode: text("fulfillment_mode").$type<FulfillmentMode>().notNull(),
  deliveryEstimateEn: text("delivery_estimate_en").notNull(),
  deliveryEstimatePt: text("delivery_estimate_pt").notNull(),
  active: boolean("active").notNull().default(true),
  featured: boolean("featured").notNull().default(false),
  imageUrl: text("image_url"),
  supplierSold: integer("supplier_sold"),
  externalStock: integer("external_stock"),
  stockSyncedAt: timestamp("stock_synced_at"),
  supplierProvider: text("supplier_provider"),
  supplierProductId: text("supplier_product_id"),
  supplierProductType: text("supplier_product_type").$type<CanbosoProductType>(),
  supplierPriceCents: integer("supplier_price_cents"),
  priceLocked: boolean("price_locked").notNull().default(false),
  purchaseRequirements: jsonb("purchase_requirements").$type<SupplierPurchaseRequirements | null>(),
  lastStockAlertAt: timestamp("last_stock_alert_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type CryptoNetwork = string;
export type UsdtNetwork = string;
export type OrderNetwork = string;
export type PaymentProviderName = "sandbox" | "nowpayments";
export type OrderPaymentProvider = PaymentProviderName | "wallet";
export type PaymentStatus =
  | "pending"
  | "confirming"
  | "confirmed"
  | "underpaid"
  | "overpaid"
  | "expired"
  | "failed"
  | "refunded";
export type FulfillmentStatus =
  | "unfulfilled"
  | "fulfilled"
  | "manual_pending"
  | "failed";
export type WalletTransactionType =
  | "topup"
  | "order_payment"
  | "order_refund"
  | "admin_credit"
  | "admin_debit";

export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    orderNumber: text("order_number").notNull().unique(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    customerEmail: text("customer_email").notNull(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    totalPriceCents: integer("total_price_cents").notNull(),
    currency: text("currency").notNull().default("USDT"),
    network: text("network").$type<OrderNetwork>().notNull(),
    paymentProvider: text("payment_provider")
      .$type<OrderPaymentProvider>()
      .notNull(),
    providerPaymentId: text("provider_payment_id").unique(),
    payAddress: text("pay_address").notNull(),
    payAmount: text("pay_amount").notNull(),
    paymentStatus: text("payment_status")
      .$type<PaymentStatus>()
      .notNull()
      .default("pending"),
    fulfillmentStatus: text("fulfillment_status")
      .$type<FulfillmentStatus>()
      .notNull()
      .default("unfulfilled"),
    deliveredPayload: text("delivered_payload"),
    supplierInputs: jsonb("supplier_inputs").$type<OrderSupplierInputs | null>(),
    supplierProvider: text("supplier_provider"),
    supplierOrderCode: text("supplier_order_code"),
    supplierOrderStatus: text("supplier_order_status"),
    supplierFulfillmentStatus: text("supplier_fulfillment_status"),
    supplierCostCents: integer("supplier_cost_cents"),
    supplierError: text("supplier_error"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    expiresAt: timestamp("expires_at").notNull(),
    paidAt: timestamp("paid_at"),
    fulfilledAt: timestamp("fulfilled_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("orders_user_id_idx").on(table.userId),
    index("orders_email_idx").on(table.customerEmail),
    index("orders_fulfillment_status_idx").on(table.fulfillmentStatus),
  ]
);

export const codeInventory = pgTable(
  "code_inventory",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    codeValue: text("code_value").notNull(),
    status: text("status")
      .$type<"available" | "delivered">()
      .notNull()
      .default("available"),
    orderId: text("order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    deliveredAt: timestamp("delivered_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("code_inventory_product_status_idx").on(table.productId, table.status),
    index("code_inventory_order_id_idx").on(table.orderId),
  ]
);

export const paymentEvents = pgTable(
  "payment_events",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    eventType: text("event_type").notNull(),
    externalId: text("external_id"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("payment_events_order_id_idx").on(table.orderId)]
);

export const catalogFeedConfig = pgTable("catalog_feed_config", {
  id: text("id").primaryKey(),
  feedUrl: text("feed_url").notNull(),
  authHeaderName: text("auth_header_name"),
  authHeaderValue: text("auth_header_value"),
  canbosoApiKey: text("canboso_api_key"),
  markupPercent: integer("markup_percent").notNull().default(35),
  minProfitCents: integer("min_profit_cents").notNull().default(50),
  autoFulfillCanboso: boolean("auto_fulfill_canboso").notNull().default(true),
  lowBalanceThresholdCents: integer("low_balance_threshold_cents")
    .notNull()
    .default(2000),
  lastLowBalanceAlertAt: timestamp("last_low_balance_alert_at"),
  replaceExisting: boolean("replace_existing").notNull().default(false),
  syncIntervalSeconds: integer("sync_interval_seconds").notNull().default(120),
  liveCheckoutCheck: boolean("live_checkout_check").notNull().default(true),
  failClosedOnCheckout: boolean("fail_closed_on_checkout").notNull().default(false),
  enabled: boolean("enabled").notNull().default(true),
  stockAlertsEnabled: boolean("stock_alerts_enabled").notNull().default(true),
  stockAlertsChannelId: text("stock_alerts_channel_id"),
  stockAlertsMinAdded: integer("stock_alerts_min_added").notNull().default(1),
  stockAlertsCooldownMinutes: integer("stock_alerts_cooldown_minutes")
    .notNull()
    .default(10),
  lastSyncedAt: timestamp("last_synced_at"),
  lastSyncStatus: text("last_sync_status").$type<"ok" | "error">(),
  lastSyncError: text("last_sync_error"),
  lastImportedCount: integer("last_imported_count"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const walletTopups = pgTable(
  "wallet_topups",
  {
    id: text("id").primaryKey(),
    referenceNumber: text("reference_number").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("USDT"),
    network: text("network").$type<UsdtNetwork>().notNull(),
    paymentProvider: text("payment_provider")
      .$type<PaymentProviderName>()
      .notNull(),
    providerPaymentId: text("provider_payment_id").unique(),
    payAddress: text("pay_address").notNull(),
    payAmount: text("pay_amount").notNull(),
    status: text("status")
      .$type<PaymentStatus>()
      .notNull()
      .default("pending"),
    creditedAt: timestamp("credited_at"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("wallet_topups_user_id_idx").on(table.userId)]
);

export const walletTransactions = pgTable(
  "wallet_transactions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type").$type<WalletTransactionType>().notNull(),
    amountCents: integer("amount_cents").notNull(),
    balanceAfterCents: integer("balance_after_cents").notNull(),
    orderId: text("order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    topupId: text("topup_id").references(() => walletTopups.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("wallet_transactions_user_id_idx").on(table.userId),
    index("wallet_transactions_order_id_idx").on(table.orderId),
  ]
);

export interface TelegramBotSessionState {
  productId?: string;
  quantity?: number;
  slotMonths?: number;
  targetEmail?: string;
  customerAccounts?: string[];
  topupAmountCents?: number;
  collection?: string;
  brand?: string;
  page?: number;
  searchQuery?: string;
}

export const paymentMethods = pgTable(
  "payment_methods",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull(),
    network: text("network").notNull(),
    label: text("label").notNull(),
    networkHint: text("network_hint").notNull().default(""),
    nowpaymentsCurrency: text("nowpayments_currency").notNull(),
    speedNote: text("speed_note").notNull().default("~1-3 min"),
    feeNote: text("fee_note").notNull().default("Low (~$0.05 - $0.20)"),
    enabled: boolean("enabled").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("payment_methods_enabled_sort_idx").on(table.enabled, table.sortOrder),
  ]
);

export const telegramBotSessions = pgTable(
  "telegram_bot_sessions",
  {
    telegramId: text("telegram_id").primaryKey(),
    locale: text("locale").$type<AppLocale>().notNull().default("en"),
    contactEmail: text("contact_email"),
    stockAlertsOptIn: boolean("stock_alerts_opt_in").notNull().default(true),
    step: text("step").notNull().default("idle"),
    state: jsonb("state")
      .$type<TelegramBotSessionState>()
      .notNull()
      .default({}),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("tg_sessions_stock_alerts_idx").on(table.stockAlertsOptIn)]
);

export const productRestockSubscriptions = pgTable(
  "product_restock_subscriptions",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    telegramId: text("telegram_id").notNull(),
    locale: text("locale").$type<AppLocale>().notNull().default("en"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("restock_subs_product_idx").on(table.productId),
    index("restock_subs_tg_product_idx").on(table.telegramId, table.productId),
  ]
);

export const telegramBotConfig = pgTable("telegram_bot_config", {
  id: text("id").primaryKey(),
  botEnabled: boolean("bot_enabled").notNull().default(true),
  supportUsername: text("support_username"),
  defaultLocale: text("default_locale")
    .$type<AppLocale>()
    .notNull()
    .default("en"),
  welcomeMessageEn: text("welcome_message_en"),
  welcomeMessagePt: text("welcome_message_pt"),
  maintenanceMessageEn: text("maintenance_message_en"),
  maintenanceMessagePt: text("maintenance_message_pt"),
  adminTelegramIds: text("admin_telegram_ids"),
  requiredChannels: jsonb("required_channels").$type<RequiredChannel[]>(),
  defaultOptInNewUsers: boolean("default_opt_in_new_users")
    .notNull()
    .default(true),
  stockAlertsEnabled: boolean("stock_alerts_enabled").notNull().default(true),
  stockAlertsNotifyRestock: boolean("stock_alerts_notify_restock")
    .notNull()
    .default(true),
  stockAlertsNotifyBackInStock: boolean("stock_alerts_notify_back_in_stock")
    .notNull()
    .default(true),
  stockAlertsNotifyNewProduct: boolean("stock_alerts_notify_new_product")
    .notNull()
    .default(true),
  stockAlertsMinAdded: integer("stock_alerts_min_added").notNull().default(1),
  stockAlertsCooldownMinutes: integer("stock_alerts_cooldown_minutes")
    .notNull()
    .default(10),
  stockAlertsDigestThreshold: integer("stock_alerts_digest_threshold")
    .notNull()
    .default(5),
  notifyAdminsLowBalance: boolean("notify_admins_low_balance")
    .notNull()
    .default(true),
  notifyAdminsSupplierErrors: boolean("notify_admins_supplier_errors")
    .notNull()
    .default(true),
  notifyAdminsUnderpaid: boolean("notify_admins_underpaid")
    .notNull()
    .default(true),
  notifyAdminsManualOrders: boolean("notify_admins_manual_orders")
    .notNull()
    .default(true),
  notifyCustomersDelivery: boolean("notify_customers_delivery")
    .notNull()
    .default(true),
  notifyCustomersWallet: boolean("notify_customers_wallet")
    .notNull()
    .default(true),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export interface TelegramFreeDropMedia {
  mediaType: "photo" | "video";
  filePath: string;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
  videoMetadata?: DropVideoMetadata;
}

export const telegramFreeDrops = pgTable("telegram_free_drops", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  preview: text("preview").notNull(),
  announcement: text("announcement").notNull(),
  claimButtonText: text("claim_button_text").notNull(),
  channelId: text("channel_id").notNull(),
  channelChatId: text("channel_chat_id").notNull(),
  channelTitle: text("channel_title").notNull(),
  channelUsername: text("channel_username").notNull(),
  filePath: text("file_path").notNull(),
  fileName: text("file_name").notNull(),
  fileMimeType: text("file_mime_type").notNull(),
  fileSizeBytes: integer("file_size_bytes").notNull(),
  galleryMedia: jsonb("gallery_media").$type<TelegramFreeDropMedia[]>().notNull().default([]),
  gallerySent: boolean("gallery_sent").notNull().default(false),
  claimWindowMinutes: integer("claim_window_minutes"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  announcementMessageId: integer("announcement_message_id"),
  publishedMessageIds: jsonb("published_message_ids").$type<number[]>(),
  status: text("status").$type<"draft" | "publishing" | "published" | "paused" | "deleting">().notNull().default("draft"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export interface ChannelPostButton {
  text: string;
  url: string;
}

export type ChannelPostStatus =
  | "draft"
  | "scheduled"
  | "processing"
  | "sent"
  | "failed"
  | "skipped_oos"
  | "cancelled";

export type ChannelPostSource = "manual" | "bulk" | "spotlight";

export type ChannelPostMediaType = "none" | "photo" | "video" | "document";

export const telegramChannels = pgTable("telegram_channels", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  chatId: text("chat_id").notNull().unique(),
  locale: text("locale").$type<AppLocale>().notNull().default("en"),
  timezone: text("timezone").notNull().default("UTC"),
  enabled: boolean("enabled").notNull().default(true),
  slotTimes: jsonb("slot_times")
    .$type<string[]>()
    .notNull()
    .default(["09:00", "14:00", "20:00"]),
  autoSpotlightEnabled: boolean("auto_spotlight_enabled")
    .notNull()
    .default(false),
  spotlightIntervalHours: integer("spotlight_interval_hours")
    .notNull()
    .default(12),
  spotlightCooldownDays: integer("spotlight_cooldown_days")
    .notNull()
    .default(7),
  spotlightFeaturedOnly: boolean("spotlight_featured_only")
    .notNull()
    .default(false),
  lastSpotlightAt: timestamp("last_spotlight_at"),
  defaultFooterHtml: text("default_footer_html"),
  lastPostedAt: timestamp("last_posted_at"),
  lastError: text("last_error"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const telegramChannelPosts = pgTable(
  "telegram_channel_posts",
  {
    id: text("id").primaryKey(),
    channelId: text("channel_id")
      .notNull()
      .references(() => telegramChannels.id, { onDelete: "cascade" }),
    productId: text("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    source: text("source")
      .$type<ChannelPostSource>()
      .notNull()
      .default("manual"),
    contentHtml: text("content_html").notNull(),
    imageUrl: text("image_url"),
    mediaType: text("media_type")
      .$type<ChannelPostMediaType>()
      .notNull()
      .default("none"),
    mediaFilePath: text("media_file_path"),
    mediaFileName: text("media_file_name"),
    mediaMimeType: text("media_mime_type"),
    mediaSizeBytes: integer("media_size_bytes"),
    buttons: jsonb("buttons")
      .$type<ChannelPostButton[]>()
      .notNull()
      .default([]),
    autoBuyButton: boolean("auto_buy_button").notNull().default(true),
    skipIfOutOfStock: boolean("skip_if_out_of_stock").notNull().default(true),
    disableWebPagePreview: boolean("disable_web_page_preview")
      .notNull()
      .default(true),
    disableNotification: boolean("disable_notification")
      .notNull()
      .default(false),
    pinMessage: boolean("pin_message").notNull().default(false),
    status: text("status")
      .$type<ChannelPostStatus>()
      .notNull()
      .default("scheduled"),
    scheduledAt: timestamp("scheduled_at").notNull(),
    sentAt: timestamp("sent_at"),
    telegramMessageId: integer("telegram_message_id"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("tg_channel_posts_due_idx").on(table.status, table.scheduledAt),
    index("tg_channel_posts_channel_sched_idx").on(
      table.channelId,
      table.scheduledAt
    ),
    index("tg_channel_posts_channel_prod_sent_idx").on(
      table.channelId,
      table.productId,
      table.sentAt
    ),
  ]
);
