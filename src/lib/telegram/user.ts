import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  account,
  telegramBotSessions,
  user,
  type TelegramBotSessionState,
} from "@/db/schema";
import { isAdminTelegramId } from "@/lib/telegram-auth";
import type { TelegramUser } from "@/lib/telegram/api";
import { getTelegramBotConfig } from "@/lib/telegram/config";
import type { BotLocale } from "@/lib/telegram/i18n";

export async function ensureTelegramUser(tgUser: TelegramUser) {
  const telegramId = String(tgUser.id);
  const fullName =
    [tgUser.first_name, tgUser.last_name].filter(Boolean).join(" ").trim() ||
    (tgUser.username ? `@${tgUser.username}` : `User ${telegramId}`);
  const username = tgUser.username ?? null;
  const promoteAdmin = isAdminTelegramId(telegramId);
  const now = new Date();

  const [existing] = await db
    .select()
    .from(user)
    .where(eq(user.telegramId, telegramId))
    .limit(1);

  let dbUser = existing;
  if (dbUser) {
    const [updated] = await db
      .update(user)
      .set({
        name: fullName,
        telegramUsername: username,
        ...(promoteAdmin ? { role: "admin" } : {}),
        updatedAt: now,
      })
      .where(eq(user.id, dbUser.id))
      .returning();
    dbUser = updated;
  } else {
    const [inserted] = await db
      .insert(user)
      .values({
        id: crypto.randomUUID(),
        name: fullName,
        email: `tg_${telegramId}@telegram.grenshop.local`,
        emailVerified: true,
        image: null,
        role: promoteAdmin ? "admin" : "customer",
        telegramId,
        telegramUsername: username,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    dbUser = inserted;
  }

  const [existingAccount] = await db
    .select({ id: account.id })
    .from(account)
    .where(
      and(
        eq(account.providerId, "telegram"),
        eq(account.accountId, telegramId)
      )
    )
    .limit(1);

  if (!existingAccount) {
    await db
      .insert(account)
      .values({
        id: crypto.randomUUID(),
        accountId: telegramId,
        providerId: "telegram",
        userId: dbUser.id,
      })
      .onConflictDoNothing();
  }

  return dbUser;
}

export async function getBotSession(
  telegramId: string,
  tgLanguageCode?: string
) {
  const [existing] = await db
    .select()
    .from(telegramBotSessions)
    .where(eq(telegramBotSessions.telegramId, telegramId))
    .limit(1);

  if (existing) {
    return existing;
  }

  const cfg = await getTelegramBotConfig().catch(() => null);
  const langLower = tgLanguageCode?.toLowerCase() ?? "";
  const initialLocale: BotLocale = langLower.startsWith("pt")
    ? "pt-BR"
    : langLower.startsWith("en")
      ? "en"
      : (cfg?.defaultLocale ?? "en");

  const [created] = await db
    .insert(telegramBotSessions)
    .values({
      telegramId,
      locale: initialLocale,
      stockAlertsOptIn: cfg?.defaultOptInNewUsers ?? true,
      step: "idle",
      state: {},
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();

  if (created) return created;

  const [fallback] = await db
    .select()
    .from(telegramBotSessions)
    .where(eq(telegramBotSessions.telegramId, telegramId))
    .limit(1);

  return fallback!;
}

export async function updateBotSession(
  telegramId: string,
  patch: Partial<{
    locale: BotLocale;
    contactEmail: string | null;
    step: string;
    state: TelegramBotSessionState;
  }>
) {
  const [updated] = await db
    .update(telegramBotSessions)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(eq(telegramBotSessions.telegramId, telegramId))
    .returning();

  return updated;
}

export async function resetBotWizard(telegramId: string) {
  return updateBotSession(telegramId, {
    step: "idle",
    state: {},
  });
}
