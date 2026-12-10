"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

interface TelegramWidgetUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
}

interface TelegramLoginApi {
  init?: (
    options: { bot_id: string; request_access?: string },
    callback: (user: TelegramWidgetUser | false) => void
  ) => void;
  auth?: (
    options: { bot_id: string; request_access?: string },
    callback: (user: TelegramWidgetUser | false) => void
  ) => void;
}

declare global {
  interface Window {
    Telegram?: {
      Login?: TelegramLoginApi;
    };
  }
}

export function TelegramLoginButton({
  botId,
  onSuccess,
  variant = "full",
  label,
}: {
  botId: string;
  onSuccess: () => void;
  variant?: "full" | "compact";
  label?: string;
}) {
  const t = useTranslations("auth");
  const cleanBotId = /^\d+$/.test(botId.trim()) ? botId.trim() : "";

  const onSuccessRef = useRef(onSuccess);
  const failedTextRef = useRef(t("telegramFailed"));
  const [sdkReady, setSdkReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    failedTextRef.current = t("telegramFailed");
  }, [t]);

  useEffect(() => {
    if (!cleanBotId) return;

    const handleTelegramResult = async (tgUser: TelegramWidgetUser | false) => {
      if (!tgUser) {
        setLoading(false);
        return;
      }

      setError(null);
      setLoading(true);
      try {
        const res = await fetch("/api/auth/telegram/callback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(tgUser),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            message?: string;
            error?: string;
          };
          setError(data.message || data.error || failedTextRef.current);
          setLoading(false);
          return;
        }
        onSuccessRef.current();
      } catch {
        setError(failedTextRef.current);
        setLoading(false);
      }
    };

    const initSdk = () => {
      const loginApi = window.Telegram?.Login;
      if (loginApi?.init) {
        loginApi.init(
          { bot_id: cleanBotId, request_access: "write" },
          handleTelegramResult
        );
      }
      setSdkReady(Boolean(loginApi?.auth));
    };

    if (window.Telegram?.Login?.auth) {
      initSdk();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src^="https://telegram.org/js/telegram-widget.js"]'
    );
    if (existing) {
      existing.addEventListener("load", initSdk);
      return () => existing.removeEventListener("load", initSdk);
    }

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.addEventListener("load", initSdk);
    script.addEventListener("error", () => {
      setError("Could not load Telegram Login widget.");
    });
    document.head.appendChild(script);

    return () => {
      script.removeEventListener("load", initSdk);
    };
  }, [cleanBotId]);

  const handleClick = () => {
    if (!cleanBotId || loading) return;
    const authFn = window.Telegram?.Login?.auth;
    if (!authFn) {
      setError("Telegram Login is still loading. Try again.");
      return;
    }

    setError(null);
    setLoading(true);
    authFn(
      { bot_id: cleanBotId, request_access: "write" },
      async (tgUser) => {
        if (!tgUser) {
          setLoading(false);
          return;
        }
        try {
          const res = await fetch("/api/auth/telegram/callback", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(tgUser),
          });
          if (!res.ok) {
            const data = (await res.json().catch(() => ({}))) as {
              message?: string;
              error?: string;
            };
            setError(data.message || data.error || failedTextRef.current);
            setLoading(false);
            return;
          }
          onSuccessRef.current();
        } catch {
          setError(failedTextRef.current);
          setLoading(false);
        }
      }
    );
  };

  if (!cleanBotId) {
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3 text-xs text-[var(--ink-muted)]">
        {t("telegramUnconfigured")}
      </div>
    );
  }

  const buttonClasses =
    variant === "full"
      ? "w-full min-h-12 px-4 inline-flex items-center justify-center gap-3 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer"
      : "min-h-10 px-3.5 inline-flex items-center justify-center gap-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-xs font-semibold text-white transition-colors shrink-0 cursor-pointer";

  return (
    <div className={variant === "full" ? "space-y-2" : "space-y-1.5"}>
      <button
        type="button"
        onClick={handleClick}
        disabled={loading || !sdkReady}
        className={buttonClasses}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M21.9 4.6c.3-1.3-.9-2.4-2.1-1.9L2.4 9.5c-1.2.5-1.1 2.2.1 2.6l4.4 1.4 1.7 5.2c.3 1 1.6 1.3 2.4.5l2.5-2.5 4.7 3.4c1 .7 2.4.2 2.7-1l3-14.5zM9.4 13.7l8.2-5.4c.2-.1.4.2.2.4l-6.7 6.2-.3 2.9-1.4-4.1z" />
        </svg>
        <span>
          {loading ? t("working") : label ?? t("continueTelegram")}
        </span>
      </button>

      {error && (
        <div
          role="alert"
          className="rounded-lg bg-[var(--danger-bg)] text-[var(--danger)] px-3 py-2 text-xs font-medium"
        >
          {error}
        </div>
      )}

      {variant === "full" && (
        <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
          {t("telegramSwitchHint")}
        </p>
      )}
    </div>
  );
}
