"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { TelegramLoginButton } from "./TelegramLoginButton";

export function AuthClient({
  googleEnabled,
  telegramBotId,
}: {
  googleEnabled: boolean;
  telegramBotId: string;
}) {
  const t = useTranslations("auth");
  const router = useRouter();

  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const res = await authClient.signIn.social({
        provider: "google",
        callbackURL: "/orders",
      });
      if (res?.error) {
        setError(res.error.message || t("googleFailed"));
        setGoogleLoading(false);
      }
    } catch {
      setError(t("googleFailed"));
      setGoogleLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
      <div className="space-y-3">
        {googleEnabled ? (
          <button
            type="button"
            disabled={googleLoading}
            onClick={handleGoogleSignIn}
            className="w-full min-h-12 px-4 inline-flex items-center justify-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[#8B5CF6] disabled:opacity-50 text-sm font-semibold text-[var(--ink)] transition-colors cursor-pointer"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.27 14.29c-.24-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            <span>{googleLoading ? t("working") : t("continueGoogle")}</span>
          </button>
        ) : (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3 text-xs text-[var(--ink-muted)]">
            {t("googleUnconfigured")}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 text-xs text-[var(--ink-muted)]">
        <span className="h-px flex-1 bg-[var(--border)]" />
        <span>{t("orDivider")}</span>
        <span className="h-px flex-1 bg-[var(--border)]" />
      </div>

      <TelegramLoginButton
        botId={telegramBotId}
        variant="full"
        onSuccess={() => {
          router.push("/orders");
          router.refresh();
        }}
      />

      {error && (
        <div
          role="alert"
          className="rounded-lg bg-[var(--danger-bg)] text-[var(--danger)] px-3.5 py-2.5 text-sm font-medium"
        >
          {error}
        </div>
      )}

      <p className="text-xs text-[var(--ink-muted)] pt-2 border-t border-[var(--border)] leading-relaxed">
        {t("verifiedOnlyNote")}
      </p>
    </div>
  );
}
