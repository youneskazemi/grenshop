"use client";

export interface TelegramWebAppNative {
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
      language_code?: string;
      photo_url?: string;
    };
  };
  version?: string;
  platform?: string;
  colorScheme?: "light" | "dark";
  themeParams?: Record<string, string>;
  isExpanded?: boolean;
  isFullscreen?: boolean;
  safeAreaInset?: { top?: number; bottom?: number; left?: number; right?: number };
  contentSafeAreaInset?: { top?: number; bottom?: number; left?: number; right?: number };
  ready: () => void;
  expand: () => void;
  requestFullscreen?: () => void;
  exitFullscreen?: () => void;
  disableVerticalSwipes?: () => void;
  close: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  BackButton?: {
    isVisible: boolean;
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  MainButton?: {
    text: string;
    color?: string;
    textColor?: string;
    isVisible: boolean;
    isActive: boolean;
    show: () => void;
    hide: () => void;
    enable: () => void;
    disable: () => void;
    showProgress: (leaveActive?: boolean) => void;
    hideProgress: () => void;
    setText: (text: string) => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  HapticFeedback?: {
    impactOccurred: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
    notificationOccurred: (type: "error" | "success" | "warning") => void;
    selectionChanged: () => void;
  };
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
  openTelegramLink?: (url: string) => void;
}

export function getTelegramWebApp(): TelegramWebAppNative | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    Telegram?: { WebApp?: TelegramWebAppNative };
  };
  return win.Telegram?.WebApp ?? null;
}

export function tmaReadyAndExpand(): void {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    tg.disableVerticalSwipes?.();
    if (!tg.isFullscreen) {
      tg.requestFullscreen?.();
    }
  } catch {
    // Ignore errors in non-Telegram or older WebApp environments
  }
}

export function tmaSyncTheme(isDark: boolean): void {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    const bg = isDark ? "#111827" : "#F9FAFB";
    const header = isDark ? "#0B101B" : "#111827";
    tg.setHeaderColor?.(header);
    tg.setBackgroundColor?.(bg);
  } catch {
    // Older WebApp clients may not support color calls
  }
}

export function tmaHaptic(
  kind: "tap" | "select" | "success" | "error"
): void {
  const tg = getTelegramWebApp();
  if (!tg?.HapticFeedback) return;
  try {
    if (kind === "tap") {
      tg.HapticFeedback.impactOccurred("light");
    } else if (kind === "select") {
      tg.HapticFeedback.selectionChanged();
    } else {
      tg.HapticFeedback.notificationOccurred(kind);
    }
  } catch {
    // Ignore unsupported platforms
  }
}

export function tmaOpenExternal(url: string): void {
  const tg = getTelegramWebApp();
  if (tg) {
    try {
      if (url.startsWith("https://t.me/") && tg.openTelegramLink) {
        tg.openTelegramLink(url);
        return;
      }
      if (tg.openLink) {
        tg.openLink(url);
        return;
      }
    } catch {
      // Fallback to browser window.open below
    }
  }
  if (typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
