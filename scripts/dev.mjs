import { spawn } from "node:child_process";

const children = [];
let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) {
    if (!child.killed) {
      child.kill("SIGINT");
    }
  }

  setTimeout(() => {
    for (const child of children) {
      if (!child.killed) {
        child.kill("SIGKILL");
      }
    }
    process.exit(exitCode);
  }, 500).unref();
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

const nextChild = spawn(
  process.execPath,
  ["./node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)],
  { stdio: "inherit" }
);
children.push(nextChild);

nextChild.on("exit", (code) => {
  if (!shuttingDown) {
    shutdown(code ?? 0);
  }
});

const hasBotToken = Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
const botDisabled = process.env.DISABLE_BOT_POLLING === "1";

if (hasBotToken && !botDisabled) {
  const botChild = spawn(
    process.execPath,
    ["./node_modules/tsx/dist/cli.mjs", "--env-file=.env", "scripts/bot-polling.ts"],
    { stdio: "inherit" }
  );
  children.push(botChild);

  botChild.on("exit", (code) => {
    if (!shuttingDown && code && code !== 0) {
      console.error(
        `[dev] Telegram bot poller exited with code ${code}. Next.js is still running.`
      );
    }
  });
} else {
  console.log(
    botDisabled
      ? "[dev] Telegram bot polling skipped (DISABLE_BOT_POLLING=1)."
      : "[dev] Telegram bot polling skipped (TELEGRAM_BOT_TOKEN is not set)."
  );
}
