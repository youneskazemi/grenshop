import { pool } from "../src/db";
import { LOCALE_META } from "../src/i18n/routing";
import {
  getCatalogFeedConfig,
  syncConfiguredCatalogFeed,
} from "../src/lib/catalog-sync";
import {
  tgDeleteWebhook,
  tgGetMe,
  tgGetUpdates,
  tgSetMyCommands,
} from "../src/lib/telegram/api";
import { handleTelegramUpdate } from "../src/lib/telegram/bot";
import { processDueChannelPosts } from "../src/lib/telegram/channel-scheduler";
import { getBotCommands } from "../src/lib/telegram/i18n";
import { redactTelegramToken } from "../src/lib/telegram/notify";

let running = true;

function handleSignal(signal: string) {
  console.log(`\nReceived ${signal}, stopping GrenShop Telegram bot...`);
  running = false;
}

process.on("SIGINT", () => handleSignal("SIGINT"));
process.on("SIGTERM", () => handleSignal("SIGTERM"));

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  if (!process.env.TELEGRAM_BOT_TOKEN?.trim()) {
    throw new Error("TELEGRAM_BOT_TOKEN is missing in .env");
  }

  await tgDeleteWebhook(false);
  await Promise.all(
    LOCALE_META.map((item) =>
      tgSetMyCommands(getBotCommands(item.code), item.tgLangCode)
    )
  );

  const me = await tgGetMe();
  const handle = me.result?.username ? `@${me.result.username}` : "GrenShop Bot";
  console.log(`${handle} ready (long-polling mode). Press Ctrl+C to stop.`);

  let offset = 0;
  let lastAutoSyncAt = 0;
  let lastChannelTickAt = 0;
  while (running) {
    try {
      if (process.env.DISABLE_BACKGROUND_CATALOG_SYNC !== "1") {
        const now = Date.now();
        if (now - lastAutoSyncAt >= 60_000) {
          const cfg = await getCatalogFeedConfig().catch(() => null);
          const intervalMs = Math.max(60, cfg?.syncIntervalSeconds ?? 120) * 1000;
          const lastSyncedMs = cfg?.lastSyncedAt?.getTime() ?? 0;
          if (cfg?.enabled && now - lastSyncedMs >= intervalMs) {
            lastAutoSyncAt = now;
            void syncConfiguredCatalogFeed({ timeoutMs: 10_000 }).catch((err) => {
              const msg = err instanceof Error ? err.message : "Sync failed";
              console.error("Bot background catalog sync error:", msg);
            });
          } else {
            lastAutoSyncAt = now;
          }
        }
      }

      if (
        process.env.DISABLE_BACKGROUND_CHANNEL_SCHEDULER !== "1" &&
        process.env.DISABLE_BACKGROUND_CATALOG_SYNC !== "1"
      ) {
        const now = Date.now();
        if (now - lastChannelTickAt >= 30_000) {
          lastChannelTickAt = now;
          void processDueChannelPosts({ limit: 10 }).catch((err) => {
            const msg =
              err instanceof Error ? err.message : "Channel scheduler failed";
            console.error("Bot background channel scheduler error:", msg);
          });
        }
      }

      const res = await tgGetUpdates(offset, 25);
      if (!res.ok) {
        console.error("getUpdates error:", res.error ?? "unknown error");
        await sleep(3000);
        continue;
      }

      const updates = res.result ?? [];
      for (const upd of updates) {
        offset = Math.max(offset, upd.update_id + 1);
        try {
          await handleTelegramUpdate(upd);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Update failed";
          console.error(
            `Error handling update ${upd.update_id}:`,
            redactTelegramToken(msg)
          );
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Polling loop error";
      console.error("Polling error:", redactTelegramToken(msg));
      await sleep(3000);
    }
  }
}

main()
  .catch((err) => {
    console.error(
      "Bot startup failed:",
      redactTelegramToken(err instanceof Error ? err.message : String(err))
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
