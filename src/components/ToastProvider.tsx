"use client";

import { CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

type Toast = { text: string; tone: "success" | "error" };
const ToastContext = createContext<((toast: Toast) => void) | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, showToast] = useState<Toast | null>(null);
  const miniApp = usePathname()?.endsWith("/tg");

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => showToast(null), toast.tone === "error" ? 6500 : 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const isError = toast?.tone === "error";
  const Icon = isError ? WarningCircle : CheckCircle;

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      <div
        role="status"
        aria-atomic="true"
        className={`pointer-events-none fixed inset-x-4 z-[70] flex justify-center sm:inset-x-6 sm:justify-end lg:inset-x-8 ${
          miniApp
            ? "bottom-[calc(5.5rem+var(--tg-safe-area-inset-bottom,0px)+env(safe-area-inset-bottom,0px))]"
            : "bottom-[calc(1rem+env(safe-area-inset-bottom,0px))]"
        }`}
      >
        {toast && (
          <div className="flex w-fit max-w-full items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 ps-2.5 pe-5 text-start text-sm leading-5 font-semibold text-[var(--ink)] sm:min-w-40 sm:max-w-sm">
            <span
              aria-hidden="true"
              className={`grid size-8 shrink-0 place-items-center rounded-lg ${
                isError
                  ? "bg-[var(--danger-bg)] text-[var(--danger)]"
                  : "bg-[var(--violet-brand)]/15 text-[var(--violet-ink)]"
              }`}
            >
              <Icon size={19} weight="fill" />
            </span>
            <span className="min-w-0 [overflow-wrap:anywhere]">{toast.text}</span>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const showToast = useContext(ToastContext);
  if (!showToast) throw new Error("useToast requires ToastProvider");
  return showToast;
}

export function useCopyToast() {
  const showToast = useToast();
  const t = useTranslations("checkout");

  return useCallback(async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      showToast({ text: t("copyFailed"), tone: "error" });
      return false;
    }
    showToast({ text: t("copied"), tone: "success" });
    return true;
  }, [showToast, t]);
}
