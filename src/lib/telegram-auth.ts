import crypto from "node:crypto";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, getSessionFromCtx } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { account, user } from "@/db/schema";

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

          const [existingUser] = await db
            .select()
            .from(user)
            .where(eq(user.telegramId, telegramId))
            .limit(1);

          let targetUser = existingUser;
          const promoteAdmin = isAdminTelegramId(telegramId);

          if (targetUser) {
            const [updated] = await db
              .update(user)
              .set({
                name: fullName,
                telegramUsername: username,
                image: payload.photo_url ?? targetUser.image,
                ...(promoteAdmin ? { role: "admin" } : {}),
                updatedAt: now,
              })
              .where(eq(user.id, targetUser.id))
              .returning();
            targetUser = updated;
          } else {
            const newId = crypto.randomUUID();
            const [inserted] = await db
              .insert(user)
              .values({
                id: newId,
                name: fullName,
                email: `tg_${telegramId}@telegram.grenshop.local`,
                emailVerified: true,
                image: payload.photo_url ?? null,
                role: promoteAdmin ? "admin" : "customer",
                telegramId,
                telegramUsername: username,
                createdAt: now,
                updatedAt: now,
              })
              .returning();
            targetUser = inserted;
          }

          await ensureTelegramAccountRow(targetUser.id, telegramId);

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
