import crypto from "node:crypto";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, getSessionFromCtx } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { account, user } from "@/db/schema";
import { isEffectiveAdminTelegramId } from "@/lib/telegram/config";

export const TelegramAuthPayloadSchema = z.object({
  id: z.union([z.number(), z.string()]).transform((v) => String(v).trim()),
  first_name: z.string().min(1),
  last_name: z.string().optional(),
  username: z.string().optional(),
  photo_url: z.string().optional(),
  auth_date: z.coerce.number().int(),
  hash: z.string().min(1),
});

export type TelegramAuthPayload = z.infer<typeof TelegramAuthPayloadSchema>;

export interface TelegramWebAppUser {
  id: string;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
}

const TelegramWebAppAuthSchema = z.object({
  initData: z.string().min(1).max(8192),
});

function parseCommaList(raw?: string): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function getPublicTelegramBotId(): string {
  const raw = (process.env.TELEGRAM_BOT_TOKEN ?? "").split(":")[0]?.trim() ?? "";
  return /^\d+$/.test(raw) ? raw : "";
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return parseCommaList(process.env.ADMIN_EMAILS).has(email.toLowerCase());
}

export function isAdminTelegramId(telegramId?: string | null): boolean {
  if (!telegramId) return false;
  return parseCommaList(process.env.ADMIN_TELEGRAM_IDS).has(
    telegramId.toLowerCase()
  );
}

export function computeTelegramHash(
  data: Omit<TelegramAuthPayload, "hash">,
  botToken: string
): string {
  const entries: [string, string][] = [];
  for (const [key, val] of Object.entries(data)) {
    if (val === undefined || val === null || val === "") continue;
    entries.push([key, String(val)]);
  }
  entries.sort(([a], [b]) => a.localeCompare(b));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join("\n");

  const secretKey = crypto.createHash("sha256").update(botToken).digest();
  return crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");
}

export function verifyTelegramLogin(
  data: TelegramAuthPayload,
  botToken: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): boolean {
  if (!botToken) return false;
  if (Math.abs(nowSeconds - data.auth_date) > 86400) {
    return false;
  }

  const { hash, ...rest } = data;
  const expected = computeTelegramHash(rest, botToken);
  const a = Buffer.from(hash.toLowerCase(), "utf8");
  const b = Buffer.from(expected.toLowerCase(), "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function computeTelegramWebAppHash(
  params: URLSearchParams | Record<string, string>,
  botToken: string
): string {
  const entries: [string, string][] = [];
  if (params instanceof URLSearchParams) {
    for (const [k, v] of params.entries()) {
      if (k === "hash") continue;
      entries.push([k, v]);
    }
  } else {
    for (const [k, v] of Object.entries(params)) {
      if (k === "hash") continue;
      entries.push([k, v]);
    }
  }
  entries.sort(([a], [b]) => a.localeCompare(b));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join("\n");

  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(botToken)
    .digest();
  return crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");
}

export function verifyTelegramWebAppInitData(
  initData: string,
  botToken: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  maxAgeSeconds = 86400
):
  | {
      ok: true;
      user: TelegramWebAppUser;
      authDate: number;
      startParam: string | null;
    }
  | { ok: false; error: string } {
  if (!botToken || !initData.trim()) {
    return { ok: false, error: "Missing bot token or initData" };
  }

  const params = new URLSearchParams(initData);
  const hash = params.get("hash")?.trim() ?? "";
  const authDateRaw = Number(params.get("auth_date") ?? "0");
  const userJson = params.get("user");

  if (!hash || !Number.isFinite(authDateRaw) || authDateRaw <= 0 || !userJson) {
    return { ok: false, error: "Malformed initData payload" };
  }

  if (Math.abs(nowSeconds - authDateRaw) > maxAgeSeconds) {
    return { ok: false, error: "Expired Telegram WebApp initData" };
  }

  const expected = computeTelegramWebAppHash(params, botToken);
  const a = Buffer.from(hash.toLowerCase(), "utf8");
  const b = Buffer.from(expected.toLowerCase(), "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: "Invalid Telegram WebApp signature" };
  }

  try {
    const rawUser = JSON.parse(userJson) as Record<string, unknown>;
    const rawId =
      typeof rawUser.id === "number" || typeof rawUser.id === "string"
        ? String(rawUser.id).trim()
        : "";
    const firstName =
      typeof rawUser.first_name === "string" ? rawUser.first_name.trim() : "";

    if (!/^\d+$/.test(rawId) || !firstName) {
      return { ok: false, error: "Invalid user data in initData" };
    }

    return {
      ok: true,
      user: {
        id: rawId,
        first_name: firstName,
        last_name:
          typeof rawUser.last_name === "string"
            ? rawUser.last_name.trim() || undefined
            : undefined,
        username:
          typeof rawUser.username === "string"
            ? rawUser.username.trim() || undefined
            : undefined,
        language_code:
          typeof rawUser.language_code === "string"
            ? rawUser.language_code.trim() || undefined
            : undefined,
        photo_url:
          typeof rawUser.photo_url === "string"
            ? rawUser.photo_url.trim() || undefined
            : undefined,
      },
      authDate: authDateRaw,
      startParam: params.get("start_param")?.trim() || null,
    };
  } catch {
    return { ok: false, error: "Failed to parse user JSON in initData" };
  }
}

async function ensureTelegramAccountRow(
  userId: string,
  telegramId: string
): Promise<void> {
  const [existing] = await db
    .select()
    .from(account)
    .where(
      and(
        eq(account.providerId, "telegram"),
        eq(account.accountId, telegramId)
      )
    )
    .limit(1);

  if (!existing) {
    await db.insert(account).values({
      id: crypto.randomUUID(),
      accountId: telegramId,
      providerId: "telegram",
      userId,
    });
  }
}

async function upsertTelegramUser(params: {
  telegramId: string;
  firstName: string;
  lastName?: string;
  username?: string;
  photoUrl?: string;
}) {
  const fullName =
    [params.firstName, params.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    (params.username ? `@${params.username}` : `User ${params.telegramId}`);
  const username = params.username ?? null;
  const now = new Date();
  const promoteAdmin =
    isAdminTelegramId(params.telegramId) ||
    (await isEffectiveAdminTelegramId(params.telegramId));

  const [existingUser] = await db
    .select()
    .from(user)
    .where(eq(user.telegramId, params.telegramId))
    .limit(1);

  let targetUser = existingUser;
  if (targetUser) {
    const [updated] = await db
      .update(user)
      .set({
        name: fullName,
        telegramUsername: username,
        image: params.photoUrl ?? targetUser.image,
        ...(promoteAdmin ? { role: "admin" } : {}),
        updatedAt: now,
      })
      .where(eq(user.id, targetUser.id))
      .returning();
    targetUser = updated;
  } else {
    const [inserted] = await db
      .insert(user)
      .values({
        id: crypto.randomUUID(),
        name: fullName,
        email: `tg_${params.telegramId}@telegram.grenshop.local`,
        emailVerified: true,
        image: params.photoUrl ?? null,
        role: promoteAdmin ? "admin" : "customer",
        telegramId: params.telegramId,
        telegramUsername: username,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    targetUser = inserted;
  }

  await ensureTelegramAccountRow(targetUser.id, params.telegramId);
  return targetUser;
}

export function telegramAuthPlugin(): BetterAuthPlugin {
  return {
    id: "telegram-auth",
    endpoints: {
      telegramCallback: createAuthEndpoint(
        "/telegram/callback",
        { method: "POST" },
        async (ctx) => {
          const botToken = process.env.TELEGRAM_BOT_TOKEN;
          if (!botToken) {
            throw new APIError("SERVICE_UNAVAILABLE", {
              message: "Telegram login is not configured on this server",
            });
          }

          const parsed = TelegramAuthPayloadSchema.safeParse(ctx.body);
          if (!parsed.success) {
            throw new APIError("BAD_REQUEST", {
              message: "Invalid Telegram login payload",
            });
          }

          const payload = parsed.data;
          if (!verifyTelegramLogin(payload, botToken)) {
            throw new APIError("UNAUTHORIZED", {
              message: "Invalid or expired Telegram authentication signature",
            });
          }

          const telegramId = payload.id;
          const fullName =
            [payload.first_name, payload.last_name]
              .filter(Boolean)
              .join(" ")
              .trim() ||
            (payload.username ? `@${payload.username}` : `User ${telegramId}`);
          const username = payload.username ?? null;
          const now = new Date();

          const currentSession = await getSessionFromCtx(ctx);
          if (currentSession?.user) {
            const [conflict] = await db
              .select({ id: user.id })
              .from(user)
              .where(
                and(
                  eq(user.telegramId, telegramId),
                  ne(user.id, currentSession.user.id)
                )
              )
              .limit(1);

            if (conflict) {
              throw new APIError("CONFLICT", {
                message:
                  "This Telegram account is already linked to another GrenShop user",
              });
            }

            const promoteAdmin = isAdminTelegramId(telegramId);
            await db
              .update(user)
              .set({
                telegramId,
                telegramUsername: username,
                ...(promoteAdmin ? { role: "admin" } : {}),
                updatedAt: now,
              })
              .where(eq(user.id, currentSession.user.id));

            await ensureTelegramAccountRow(currentSession.user.id, telegramId);
            return ctx.json({ ok: true, linked: true });
          }

          const targetUser = await upsertTelegramUser({
            telegramId,
            firstName: payload.first_name,
            lastName: payload.last_name,
            username: payload.username,
            photoUrl: payload.photo_url,
          });

          const session = await ctx.context.internalAdapter.createSession(
            targetUser.id
          );
          if (!session) {
            throw new APIError("INTERNAL_SERVER_ERROR", {
              message: "Could not create session",
            });
          }

          await setSessionCookie(ctx, {
            session,
            user: targetUser,
          });

          return ctx.json({ ok: true, linked: false });
        }
      ),
      telegramWebApp: createAuthEndpoint(
        "/telegram/webapp",
        { method: "POST" },
        async (ctx) => {
          const botToken = process.env.TELEGRAM_BOT_TOKEN;
          if (!botToken) {
            throw new APIError("SERVICE_UNAVAILABLE", {
              message: "Telegram Mini App auth is not configured on this server",
            });
          }

          const parsed = TelegramWebAppAuthSchema.safeParse(ctx.body);
          if (!parsed.success) {
            throw new APIError("BAD_REQUEST", {
              message: "Missing initData payload",
            });
          }

          const verified = verifyTelegramWebAppInitData(
            parsed.data.initData,
            botToken
          );
          if (!verified.ok) {
            throw new APIError("UNAUTHORIZED", {
              message: verified.error,
            });
          }

          const targetUser = await upsertTelegramUser({
            telegramId: verified.user.id,
            firstName: verified.user.first_name,
            lastName: verified.user.last_name,
            username: verified.user.username,
            photoUrl: verified.user.photo_url,
          });

          const session = await ctx.context.internalAdapter.createSession(
            targetUser.id
          );
          if (!session) {
            throw new APIError("INTERNAL_SERVER_ERROR", {
              message: "Could not create Mini App session",
            });
          }

          await setSessionCookie(ctx, {
            session,
            user: targetUser,
          });

          return ctx.json({
            ok: true,
            token: session.token,
            startParam: verified.startParam,
            user: {
              id: targetUser.id,
              name: targetUser.name,
              email: targetUser.email,
              role: targetUser.role,
              telegramId: targetUser.telegramId,
              telegramUsername: targetUser.telegramUsername,
              walletBalanceCents: targetUser.walletBalanceCents,
            },
          });
        }
      ),
      telegramUnlink: createAuthEndpoint(
        "/telegram/unlink",
        { method: "POST" },
        async (ctx) => {
          const currentSession = await getSessionFromCtx(ctx);
          if (!currentSession?.user) {
            throw new APIError("UNAUTHORIZED", {
              message: "Sign in required",
            });
          }

          const otherAccounts = await db
            .select({ id: account.id })
            .from(account)
            .where(
              and(
                eq(account.userId, currentSession.user.id),
                ne(account.providerId, "telegram")
              )
            )
            .limit(1);

          if (otherAccounts.length === 0) {
            throw new APIError("BAD_REQUEST", {
              message:
                "Link Google before unlinking Telegram so you do not lose access to your account",
            });
          }

          await db
            .delete(account)
            .where(
              and(
                eq(account.userId, currentSession.user.id),
                eq(account.providerId, "telegram")
              )
            );

          await db
            .update(user)
            .set({
              telegramId: null,
              telegramUsername: null,
              updatedAt: new Date(),
            })
            .where(eq(user.id, currentSession.user.id));

          return ctx.json({ ok: true });
        }
      ),
    },
  };
}
