import { eq } from "drizzle-orm";
import { db } from "@/db";
import { telegramBotConfig } from "@/db/schema";
import { normalizeRequiredChannel, type RequiredChannel } from "@/lib/telegram/channel-types";
import { type BotLocale, normalizeBotLocale } from "@/lib/telegram/i18n";

export const TELEGRAM_BOT_CONFIG_ID = "default";

export interface TelegramBotSettings {
  botEnabled: boolean;
  supportUsername: string;
  defaultLocale: BotLocale;
  welcomeMessageEn: string | null;
  welcomeMessagePt: string | null;
  maintenanceMessageEn: string | null;
  maintenanceMessagePt: string | null;
  adminTelegramIdsRaw: string;
  requiredChannels: RequiredChannel[];
  requiredChannelsFromEnv: boolean;
  envAdminTelegramIds: string[];
  effectiveAdminTelegramIds: string[];
  defaultOptInNewUsers: boolean;
  stockAlertsEnabled: boolean;
  stockAlertsNotifyRestock: boolean;
  stockAlertsNotifyBackInStock: boolean;
  stockAlertsNotifyNewProduct: boolean;
  stockAlertsMinAdded: number;
  stockAlertsCooldownMinutes: number;
  stockAlertsDigestThreshold: number;
  notifyAdminsLowBalance: boolean;
  notifyAdminsSupplierErrors: boolean;
  notifyAdminsUnderpaid: boolean;
  notifyAdminsManualOrders: boolean;
  notifyCustomersDelivery: boolean;
  notifyCustomersWallet: boolean;
  updatedAt: string | null;
}

export type SaveTelegramBotConfigInput = Partial<{
  botEnabled: boolean;
  supportUsername: string | null;
  defaultLocale: BotLocale;
  welcomeMessageEn: string | null;
  welcomeMessagePt: string | null;
  maintenanceMessageEn: string | null;
  maintenanceMessagePt: string | null;
  adminTelegramIds: string | null;
  defaultOptInNewUsers: boolean;
  stockAlertsEnabled: boolean;
  stockAlertsNotifyRestock: boolean;
  stockAlertsNotifyBackInStock: boolean;
  stockAlertsNotifyNewProduct: boolean;
  stockAlertsMinAdded: number;
  stockAlertsCooldownMinutes: number;
  stockAlertsDigestThreshold: number;
  notifyAdminsLowBalance: boolean;
  notifyAdminsSupplierErrors: boolean;
  notifyAdminsUnderpaid: boolean;
  notifyAdminsManualOrders: boolean;
  notifyCustomersDelivery: boolean;
  notifyCustomersWallet: boolean;
}>;

export function parseNumericTelegramIds(raw?: string | null): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter((s) => /^-?\d+$/.test(s))
    )
  );
}

export function normalizeTelegramUsername(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/t\.me\//i, "")
    .replace(/^@+/, "")
    .split(/[/?#]/)[0]
    ?.trim();
  if (!cleaned) return null;
  if (!/^[A-Za-z0-9_]{3,32}$/.test(cleaned)) {
    throw new Error(
      "Support username must be 3-32 letters, numbers, or underscores"
    );
  }
  return cleaned;
}

function cleanOptionalMessage(
  raw: string | null | undefined,
  maxLen = 600
): string | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function getEnvDefaultSupportUsername(): string {
  return (
    process.env.NEXT_PUBLIC_TELEGRAM_SUPPORT_USERNAME?.trim().replace(
      /^@/,
      ""
    ) || "GrenShopSupport"
  );
}

function mapConfigRowToSettings(
  row: typeof telegramBotConfig.$inferSelect | null
): TelegramBotSettings {
  const envAdminTelegramIds = parseNumericTelegramIds(
    process.env.ADMIN_TELEGRAM_IDS
  );
  const dbAdminIds = parseNumericTelegramIds(row?.adminTelegramIds);
  const effectiveAdminTelegramIds = Array.from(
    new Set([...envAdminTelegramIds, ...dbAdminIds])
  );

  const envChannels = (process.env.TELEGRAM_REQUIRED_CHANNELS ?? "")
    .split(",")
    .map((input) => input.trim().toLowerCase())
    .filter(Boolean)
    .map((input) => normalizeRequiredChannel(input) ?? input);
  return {
    requiredChannels: row?.requiredChannels ?? [...new Set(envChannels)].map((handle) => ({ handle, enabled: true })),
    requiredChannelsFromEnv: row?.requiredChannels == null && envChannels.length > 0,
    botEnabled: row?.botEnabled ?? true,
    supportUsername:
      row?.supportUsername?.trim() || getEnvDefaultSupportUsername(),
    defaultLocale: normalizeBotLocale(row?.defaultLocale, "en"),
    welcomeMessageEn: row?.welcomeMessageEn ?? null,
    welcomeMessagePt: row?.welcomeMessagePt ?? null,
    maintenanceMessageEn: row?.maintenanceMessageEn ?? null,
    maintenanceMessagePt: row?.maintenanceMessagePt ?? null,
    adminTelegramIdsRaw: dbAdminIds.join(", "),
    envAdminTelegramIds,
    effectiveAdminTelegramIds,
    defaultOptInNewUsers: row?.defaultOptInNewUsers ?? true,
    stockAlertsEnabled: row?.stockAlertsEnabled ?? true,
    stockAlertsNotifyRestock: row?.stockAlertsNotifyRestock ?? true,
    stockAlertsNotifyBackInStock: row?.stockAlertsNotifyBackInStock ?? true,
    stockAlertsNotifyNewProduct: row?.stockAlertsNotifyNewProduct ?? true,
    stockAlertsMinAdded: Math.max(1, row?.stockAlertsMinAdded ?? 1),
    stockAlertsCooldownMinutes: Math.max(
      0,
      row?.stockAlertsCooldownMinutes ?? 10
    ),
    stockAlertsDigestThreshold: Math.max(
      1,
      row?.stockAlertsDigestThreshold ?? 5
    ),
    notifyAdminsLowBalance: row?.notifyAdminsLowBalance ?? true,
    notifyAdminsSupplierErrors: row?.notifyAdminsSupplierErrors ?? true,
    notifyAdminsUnderpaid: row?.notifyAdminsUnderpaid ?? true,
    notifyAdminsManualOrders: row?.notifyAdminsManualOrders ?? true,
    notifyCustomersDelivery: row?.notifyCustomersDelivery ?? true,
    notifyCustomersWallet: row?.notifyCustomersWallet ?? true,
    updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

export async function getTelegramBotConfig(): Promise<TelegramBotSettings> {
  const [row] = await db
    .select()
    .from(telegramBotConfig)
    .where(eq(telegramBotConfig.id, TELEGRAM_BOT_CONFIG_ID))
    .limit(1);

  return mapConfigRowToSettings(row ?? null);
}

export async function saveTelegramBotConfig(
  patch: SaveTelegramBotConfigInput
): Promise<TelegramBotSettings> {
  const [existing] = await db
    .select()
    .from(telegramBotConfig)
    .where(eq(telegramBotConfig.id, TELEGRAM_BOT_CONFIG_ID))
    .limit(1);

  const nextSupport =
    patch.supportUsername !== undefined
      ? normalizeTelegramUsername(patch.supportUsername)
      : (existing?.supportUsername ?? null);

  const nextWelcomeEn =
    patch.welcomeMessageEn !== undefined
      ? cleanOptionalMessage(patch.welcomeMessageEn)
      : (existing?.welcomeMessageEn ?? null);
  const nextWelcomePt =
    patch.welcomeMessagePt !== undefined
      ? cleanOptionalMessage(patch.welcomeMessagePt)
      : (existing?.welcomeMessagePt ?? null);
  const nextMaintEn =
    patch.maintenanceMessageEn !== undefined
      ? cleanOptionalMessage(patch.maintenanceMessageEn)
      : (existing?.maintenanceMessageEn ?? null);
  const nextMaintPt =
    patch.maintenanceMessagePt !== undefined
      ? cleanOptionalMessage(patch.maintenanceMessagePt)
      : (existing?.maintenanceMessagePt ?? null);

  const nextAdminIds =
    patch.adminTelegramIds !== undefined
      ? parseNumericTelegramIds(patch.adminTelegramIds).join(", ") || null
      : (existing?.adminTelegramIds ?? null);

  const clampInt = (val: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Math.round(val)));

  const nextValues = {
    botEnabled: patch.botEnabled ?? existing?.botEnabled ?? true,
    supportUsername: nextSupport,
    defaultLocale: normalizeBotLocale(
      patch.defaultLocale ?? existing?.defaultLocale,
      "en"
    ),
    welcomeMessageEn: nextWelcomeEn,
    welcomeMessagePt: nextWelcomePt,
    maintenanceMessageEn: nextMaintEn,
    maintenanceMessagePt: nextMaintPt,
    adminTelegramIds: nextAdminIds,
    defaultOptInNewUsers:
      patch.defaultOptInNewUsers ?? existing?.defaultOptInNewUsers ?? true,
    stockAlertsEnabled:
      patch.stockAlertsEnabled ?? existing?.stockAlertsEnabled ?? true,
    stockAlertsNotifyRestock:
      patch.stockAlertsNotifyRestock ??
      existing?.stockAlertsNotifyRestock ??
      true,
    stockAlertsNotifyBackInStock:
      patch.stockAlertsNotifyBackInStock ??
      existing?.stockAlertsNotifyBackInStock ??
      true,
    stockAlertsNotifyNewProduct:
      patch.stockAlertsNotifyNewProduct ??
      existing?.stockAlertsNotifyNewProduct ??
      true,
    stockAlertsMinAdded: clampInt(
      patch.stockAlertsMinAdded ?? existing?.stockAlertsMinAdded ?? 1,
      1,
      10_000
    ),
    stockAlertsCooldownMinutes: clampInt(
      patch.stockAlertsCooldownMinutes ??
        existing?.stockAlertsCooldownMinutes ??
        10,
      0,
      1440
    ),
    stockAlertsDigestThreshold: clampInt(
      patch.stockAlertsDigestThreshold ??
        existing?.stockAlertsDigestThreshold ??
        5,
      1,
      50
    ),
    notifyAdminsLowBalance:
      patch.notifyAdminsLowBalance ?? existing?.notifyAdminsLowBalance ?? true,
    notifyAdminsSupplierErrors:
      patch.notifyAdminsSupplierErrors ??
      existing?.notifyAdminsSupplierErrors ??
      true,
    notifyAdminsUnderpaid:
      patch.notifyAdminsUnderpaid ?? existing?.notifyAdminsUnderpaid ?? true,
    notifyAdminsManualOrders:
      patch.notifyAdminsManualOrders ??
      existing?.notifyAdminsManualOrders ??
      true,
    notifyCustomersDelivery:
      patch.notifyCustomersDelivery ??
      existing?.notifyCustomersDelivery ??
      true,
    notifyCustomersWallet:
      patch.notifyCustomersWallet ?? existing?.notifyCustomersWallet ?? true,
    updatedAt: new Date(),
  };

  const [saved] = await db
    .insert(telegramBotConfig)
    .values({
      id: TELEGRAM_BOT_CONFIG_ID,
      ...nextValues,
    })
    .onConflictDoUpdate({
      target: telegramBotConfig.id,
      set: nextValues,
    })
    .returning();

  return mapConfigRowToSettings(saved);
}

export async function saveRequiredChannels(requiredChannels: RequiredChannel[]): Promise<void> {
  const values = { requiredChannels, updatedAt: new Date() };
  await db.insert(telegramBotConfig)
    .values({ id: TELEGRAM_BOT_CONFIG_ID, ...values })
    .onConflictDoUpdate({ target: telegramBotConfig.id, set: values });
}

export async function getEffectiveAdminTelegramIds(): Promise<string[]> {
  const cfg = await getTelegramBotConfig();
  return cfg.effectiveAdminTelegramIds;
}

export async function isEffectiveAdminTelegramId(
  telegramId?: string | null
): Promise<boolean> {
  if (!telegramId) return false;
  const ids = await getEffectiveAdminTelegramIds();
  return ids.includes(telegramId.trim());
}
