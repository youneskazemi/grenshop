"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowsClockwise,
  Bell,
  Megaphone,
  PaperPlaneTilt,
  Robot,
} from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { type AppLocale, isAppLocale, LOCALE_META } from "@/i18n/routing";
import { AdminRequiredChannels } from "@/components/AdminRequiredChannels";
import type { RequiredChannel } from "@/lib/telegram/channel-types";

interface BotSettingsDTO {
  botEnabled: boolean;
  supportUsername: string;
  defaultLocale: AppLocale;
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

interface TelegramAdminStatusResponse {
  configured: boolean;
  botUsername: string | null;
  webhookSecretConfigured: boolean;
  appUrl: string;
  miniAppUrl?: string;
  botInfo: {
    id: number;
    username: string | null;
    firstName: string;
  } | null;
  webhookInfo: {
    url: string;
    pending_update_count: number;
    last_error_message?: string;
  } | null;
  menuButton?: {
    type: string;
    text?: string;
    web_app?: { url: string };
  } | null;
  settings: BotSettingsDTO;
  stats: {
    totalBotUsers: number;
    activeBotSubscribers: number;
    pendingRestockSubscriptions: number;
  };
}

export function AdminTelegramBotPanel() {
  const t = useTranslations("admin");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [status, setStatus] = useState<TelegramAdminStatusResponse | null>(
    null
  );

  // Settings form state
  const [botEnabled, setBotEnabled] = useState(true);
  const [supportUsername, setSupportUsername] = useState("GrenShopSupport");
  const [defaultLocale, setDefaultLocale] = useState<AppLocale>("en");
  const [welcomeEn, setWelcomeEn] = useState("");
  const [welcomePt, setWelcomePt] = useState("");
  const [maintenanceEn, setMaintenanceEn] = useState("");
  const [maintenancePt, setMaintenancePt] = useState("");
  const [adminTelegramIds, setAdminTelegramIds] = useState("");
  const [defaultOptInNewUsers, setDefaultOptInNewUsers] = useState(true);

  const [stockAlertsEnabled, setStockAlertsEnabled] = useState(true);
  const [notifyRestock, setNotifyRestock] = useState(true);
  const [notifyBackInStock, setNotifyBackInStock] = useState(true);
  const [notifyNewProduct, setNotifyNewProduct] = useState(true);
  const [minAdded, setMinAdded] = useState("1");
  const [cooldownMinutes, setCooldownMinutes] = useState("10");
  const [digestThreshold, setDigestThreshold] = useState("5");

  const [notifyAdminsLowBalance, setNotifyAdminsLowBalance] = useState(true);
  const [notifyAdminsSupplierErrors, setNotifyAdminsSupplierErrors] =
    useState(true);
  const [notifyAdminsUnderpaid, setNotifyAdminsUnderpaid] = useState(true);
  const [notifyAdminsManualOrders, setNotifyAdminsManualOrders] =
    useState(true);
  const [notifyCustomersDelivery, setNotifyCustomersDelivery] = useState(true);
  const [notifyCustomersWallet, setNotifyCustomersWallet] = useState(true);

  // Broadcast state
  const [broadcastEn, setBroadcastEn] = useState("");
  const [broadcastPt, setBroadcastPt] = useState("");

  const applyResponse = useCallback((data: TelegramAdminStatusResponse) => {
    setStatus(data);
    const s = data.settings;
    setBotEnabled(s.botEnabled);
    setSupportUsername(s.supportUsername);
    setDefaultLocale(s.defaultLocale);
    setWelcomeEn(s.welcomeMessageEn ?? "");
    setWelcomePt(s.welcomeMessagePt ?? "");
    setMaintenanceEn(s.maintenanceMessageEn ?? "");
    setMaintenancePt(s.maintenanceMessagePt ?? "");
    setAdminTelegramIds(s.adminTelegramIdsRaw ?? "");
    setDefaultOptInNewUsers(s.defaultOptInNewUsers);

    setStockAlertsEnabled(s.stockAlertsEnabled);
    setNotifyRestock(s.stockAlertsNotifyRestock);
    setNotifyBackInStock(s.stockAlertsNotifyBackInStock);
    setNotifyNewProduct(s.stockAlertsNotifyNewProduct);
    setMinAdded(String(s.stockAlertsMinAdded));
    setCooldownMinutes(String(s.stockAlertsCooldownMinutes));
    setDigestThreshold(String(s.stockAlertsDigestThreshold));

    setNotifyAdminsLowBalance(s.notifyAdminsLowBalance);
    setNotifyAdminsSupplierErrors(s.notifyAdminsSupplierErrors);
    setNotifyAdminsUnderpaid(s.notifyAdminsUnderpaid);
    setNotifyAdminsManualOrders(s.notifyAdminsManualOrders);
    setNotifyCustomersDelivery(s.notifyCustomersDelivery);
    setNotifyCustomersWallet(s.notifyCustomersWallet);
  }, []);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/telegram", { cache: "no-store" });
      if (!res.ok) {
        setErrorMsg("Failed to load Telegram bot configuration");
        return;
      }
      const data = (await res.json()) as TelegramAdminStatusResponse;
      applyResponse(data);
    } catch {
      setErrorMsg("Failed to load Telegram bot configuration");
    } finally {
      setLoading(false);
    }
  }, [applyResponse]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleBotAction = async (
    action:
      | "sync_commands"
      | "register_webhook"
      | "delete_webhook"
      | "test_stock_alert"
      | "set_menu_button"
      | "reset_menu_button"
  ) => {
    setFeedback(null);
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as {
        error?: string;
        webhookUrl?: string;
        miniAppUrl?: string;
        sentCount?: number;
      };
      if (!res.ok) {
        setErrorMsg(data.error || "Telegram action failed");
        return;
      }
      await loadStatus();
      if (action === "sync_commands") {
        setFeedback(t("tgBotCommandsSynced"));
      } else if (action === "register_webhook") {
        setFeedback(
          t("tgBotWebhookRegistered", { url: data.webhookUrl ?? "" })
        );
      } else if (action === "delete_webhook") {
        setFeedback(t("tgBotWebhookCleared"));
      } else if (action === "set_menu_button") {
        setFeedback(t("tgMiniAppAttached", { url: data.miniAppUrl ?? "" }));
      } else if (action === "reset_menu_button") {
        setFeedback(t("tgMiniAppReset"));
      } else {
        setFeedback(t("stockAlertsTestSent", { count: data.sentCount ?? 1 }));
      }
    } catch {
      setErrorMsg("Telegram action failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_config",
          botEnabled,
          supportUsername: supportUsername.trim() || null,
          defaultLocale,
          welcomeMessageEn: welcomeEn.trim() || null,
          welcomeMessagePt: welcomePt.trim() || null,
          maintenanceMessageEn: maintenanceEn.trim() || null,
          maintenanceMessagePt: maintenancePt.trim() || null,
          adminTelegramIds: adminTelegramIds.trim() || null,
          defaultOptInNewUsers,
          stockAlertsEnabled,
          stockAlertsNotifyRestock: notifyRestock,
          stockAlertsNotifyBackInStock: notifyBackInStock,
          stockAlertsNotifyNewProduct: notifyNewProduct,
          stockAlertsMinAdded: Math.max(1, Number(minAdded) || 1),
          stockAlertsCooldownMinutes: Math.max(
            0,
            Number(cooldownMinutes) || 0
          ),
          stockAlertsDigestThreshold: Math.max(
            1,
            Number(digestThreshold) || 5
          ),
          notifyAdminsLowBalance,
          notifyAdminsSupplierErrors,
          notifyAdminsUnderpaid,
          notifyAdminsManualOrders,
          notifyCustomersDelivery,
          notifyCustomersWallet,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        settings?: BotSettingsDTO;
      };
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to save bot settings");
        return;
      }
      await loadStatus();
      setFeedback(t("tgConfigSaved"));
    } catch {
      setErrorMsg("Failed to save bot settings");
    } finally {
      setBusy(false);
    }
  };

  const handleBroadcast = async (previewOnly: boolean) => {
    const trimmedEn = broadcastEn.trim();
    if (!trimmedEn) {
      setErrorMsg(t("tgBroadcastEmptyError"));
      return;
    }

    if (
      !previewOnly &&
      typeof window !== "undefined" &&
      !window.confirm(
        t("tgBroadcastConfirm", {
          count: status?.stats.activeBotSubscribers ?? 0,
        })
      )
    ) {
      return;
    }

    setFeedback(null);
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_broadcast",
          messageEn: trimmedEn,
          messagePt: broadcastPt.trim() || null,
          previewOnly,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        sent?: number;
        totalTargeted?: number;
        blockedMuted?: number;
      };
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to send broadcast");
        return;
      }
      if (previewOnly) {
        setFeedback(t("tgBroadcastPreviewSent", { count: data.sent ?? 1 }));
      } else {
        setBroadcastEn("");
        setBroadcastPt("");
        await loadStatus();
        setFeedback(
          t("tgBroadcastSent", {
            sent: data.sent ?? 0,
            total: data.totalTargeted ?? 0,
            muted: data.blockedMuted ?? 0,
          })
        );
      }
    } catch {
      setErrorMsg("Failed to send broadcast");
    } finally {
      setBusy(false);
    }
  };

  if (loading && !status) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-muted)]">
        {t("tgLoadingConfig")}
      </div>
    );
  }

  const activeBotHandle =
    status?.botInfo?.username || status?.botUsername || "grenshopify_bot";

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-xl border border-[#2DD4BF] bg-[var(--mint-bg)] px-4 py-3 text-sm font-semibold text-[var(--mint-ink)]">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--border)] bg-[var(--danger-bg)] px-4 py-3 text-sm font-semibold text-[var(--danger)]"
        >
          {errorMsg}
        </div>
      )}

      {/* Card 1: Connection, Live Stats & Webhook Controls */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--ink)] flex items-center gap-2">
              <Robot size={20} weight="duotone" aria-hidden="true" />
              <span>{t("tgBotPanelTitle")}</span>
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {t("tgBotPanelSubtitle")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                status?.configured
                  ? "bg-[var(--mint-bg)] text-[var(--mint-ink)]"
                  : "bg-[var(--warning-bg)] text-[var(--warning-ink)]"
              }`}
            >
              {status?.configured
                ? t("tgBotConnected", { username: activeBotHandle })
                : t("tgBotNotConfigured")}
            </span>
            {!botEnabled && (
              <span className="rounded-lg px-3 py-1.5 text-xs font-semibold bg-[var(--warning-bg)] text-[var(--warning-ink)]">
                {t("tgMaintenanceBadge")}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">
              {t("tgStatTotalUsers")}
            </div>
            <div className="text-2xl font-bold font-mono-code tabular-nums text-[var(--ink)] mt-0.5">
              {status?.stats.totalBotUsers ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">
              {t("tgStatAlertSubscribers")}
            </div>
            <div className="text-2xl font-bold font-mono-code tabular-nums text-[var(--ink)] mt-0.5">
              {status?.stats.activeBotSubscribers ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">
              {t("tgStatItemWatchers")}
            </div>
            <div className="text-2xl font-bold font-mono-code tabular-nums text-[var(--ink)] mt-0.5">
              {status?.stats.pendingRestockSubscriptions ?? 0}
            </div>
          </div>
        </div>

        <div className="text-xs text-[var(--ink-muted)] font-mono-code break-all rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5">
          {status?.webhookInfo?.url
            ? t("tgBotWebhookActive", {
                url: status.webhookInfo.url,
                pending: status.webhookInfo.pending_update_count,
              })
            : t("tgBotWebhookNone")}
          {status?.webhookInfo?.last_error_message && (
            <div className="text-[var(--danger)] font-semibold mt-1">
              {status.webhookInfo.last_error_message}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void loadStatus()}
            className="min-h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] hover:border-[#8B5CF6] text-xs font-semibold text-[var(--ink)] disabled:opacity-50 cursor-pointer"
          >
            <ArrowsClockwise size={14} weight="bold" aria-hidden="true" />
            <span>{t("canbosoRefreshBalance")}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy || !status?.configured}
              onClick={() => handleBotAction("test_stock_alert")}
              className="min-h-10 px-4 rounded-lg border border-[var(--border)] hover:border-[#8B5CF6] text-xs font-semibold text-[var(--ink)] disabled:opacity-50 cursor-pointer"
            >
              {t("stockAlertsTestBtn")}
            </button>
            {status?.webhookInfo?.url && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleBotAction("delete_webhook")}
                className="min-h-10 px-4 rounded-lg border border-[var(--border)] hover:border-[var(--danger)] text-xs font-semibold text-[var(--ink)] disabled:opacity-50 cursor-pointer"
              >
                {t("tgBotClearWebhookBtn")}
              </button>
            )}
            <button
              type="button"
              disabled={busy || !status?.configured}
              onClick={() => handleBotAction("sync_commands")}
              className="min-h-10 px-4 rounded-lg border border-[var(--border)] hover:border-[#8B5CF6] text-xs font-semibold text-[var(--ink)] disabled:opacity-50 cursor-pointer"
            >
              {t("tgBotSyncCommandsBtn")}
            </button>
            <button
              type="button"
              disabled={busy || !status?.configured}
              onClick={() => handleBotAction("register_webhook")}
              className="min-h-10 px-4 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {t("tgBotRegisterWebhookBtn")}
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5 min-w-0">
            <div className="font-semibold text-[var(--ink)]">
              {t("tgMiniAppTitle")}
            </div>
            <div className="font-mono-code text-[11px] text-[var(--ink-muted)] break-all">
              {status?.menuButton?.type === "web_app" && status.menuButton.web_app?.url
                ? t("tgMiniAppActiveUrl", { url: status.menuButton.web_app.url })
                : t("tgMiniAppRouteHint", {
                    url: status?.miniAppUrl ?? `${status?.appUrl ?? ""}/en/tg`,
                  })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/en/tg"
              target="_blank"
              rel="noreferrer"
              className="min-h-9 px-3 inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--violet-brand)] text-xs font-semibold text-[var(--ink)]"
            >
              {t("tgMiniAppPreviewBtn")}
            </a>
            {status?.menuButton?.type === "web_app" && (
              <button
                type="button"
                disabled={busy || !status?.configured}
                onClick={() => handleBotAction("reset_menu_button")}
                className="min-h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--danger)] text-xs font-semibold text-[var(--ink)] disabled:opacity-50 cursor-pointer"
              >
                {t("tgMiniAppResetBtn")}
              </button>
            )}
            <button
              type="button"
              disabled={busy || !status?.configured}
              onClick={() => handleBotAction("set_menu_button")}
              className="min-h-9 px-3.5 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {t("tgMiniAppAttachBtn")}
            </button>
          </div>
        </div>
      </section>

      {status && (
        <AdminRequiredChannels
          key={JSON.stringify([status.settings.requiredChannelsFromEnv, status.settings.requiredChannels])}
          initialChannels={status.settings.requiredChannels}
          fromEnv={status.settings.requiredChannelsFromEnv}
        />
      )}

      {/* Cards 2-4: Unified Bot Settings Form */}
      <form onSubmit={handleSaveConfig} className="space-y-6">
        {/* Card 2: General, Support, Welcome & Maintenance */}
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)]">
              {t("tgGeneralTitle")}
            </h3>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {t("tgGeneralSubtitle")}
            </p>
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-[var(--ink)] cursor-pointer">
            <input
              type="checkbox"
              checked={botEnabled}
              onChange={(e) => setBotEnabled(e.target.checked)}
              className="size-4 accent-[#7C3AED]"
            />
            <span>{t("tgBotEnabledLabel")}</span>
          </label>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label
                htmlFor="tg-support-username"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("tgSupportUsernameLabel")}
              </label>
              <input
                id="tg-support-username"
                type="text"
                value={supportUsername}
                onChange={(e) => setSupportUsername(e.target.value)}
                placeholder="GrenShopSupport"
                className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-xs text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="tg-default-locale"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("tgDefaultLocaleLabel")}
              </label>
              <select
                id="tg-default-locale"
                value={defaultLocale}
                onChange={(e) => {
                  if (isAppLocale(e.target.value)) {
                    setDefaultLocale(e.target.value);
                  }
                }}
                className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold text-[var(--ink)]"
              >
                {LOCALE_META.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.flagEmoji} {item.nativeLabel} ({item.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="tg-admin-ids"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("tgExtraAdminsLabel")}
              </label>
              <input
                id="tg-admin-ids"
                type="text"
                value={adminTelegramIds}
                onChange={(e) => setAdminTelegramIds(e.target.value)}
                placeholder="123456789, 987654321"
                className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-xs text-[var(--ink)]"
              />
              {status?.settings.envAdminTelegramIds &&
                status.settings.envAdminTelegramIds.length > 0 && (
                  <p className="text-[11px] text-[var(--ink-muted)] font-mono-code">
                    .env: {status.settings.envAdminTelegramIds.join(", ")}
                  </p>
                )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label
                htmlFor="tg-welcome-en"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("tgWelcomeEnLabel")}
              </label>
              <textarea
                id="tg-welcome-en"
                rows={2}
                maxLength={600}
                value={welcomeEn}
                onChange={(e) => setWelcomeEn(e.target.value)}
                placeholder="Optional welcome/promo banner shown at the top of Home menu..."
                className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink)]"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="tg-welcome-pt"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("tgWelcomePtLabel")}
              </label>
              <textarea
                id="tg-welcome-pt"
                rows={2}
                maxLength={600}
                value={welcomePt}
                onChange={(e) => setWelcomePt(e.target.value)}
                placeholder="Aviso ou boas-vindas exibido no menu inicial..."
                className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink)]"
              />
            </div>
          </div>

          {!botEnabled && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[var(--border)]">
              <div className="space-y-1">
                <label
                  htmlFor="tg-maint-en"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {t("tgMaintenanceEnLabel")}
                </label>
                <textarea
                  id="tg-maint-en"
                  rows={2}
                  maxLength={600}
                  value={maintenanceEn}
                  onChange={(e) => setMaintenanceEn(e.target.value)}
                  placeholder="Optional custom maintenance reply shown while bot is paused..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink)]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="tg-maint-pt"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  {t("tgMaintenancePtLabel")}
                </label>
                <textarea
                  id="tg-maint-pt"
                  rows={2}
                  maxLength={600}
                  value={maintenancePt}
                  onChange={(e) => setMaintenancePt(e.target.value)}
                  placeholder="Mensagem de manutencao exibida enquanto o bot estiver pausado..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink)]"
                />
              </div>
            </div>
          )}
        </section>

        {/* Card 3: Live In-Bot Stock & Restock Alerts */}
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
              <Bell size={18} weight="duotone" aria-hidden="true" />
              <span>{t("stockAlertsTitle")}</span>
            </h3>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {t("stockAlertsSubtitle")}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={stockAlertsEnabled}
                onChange={(e) => setStockAlertsEnabled(e.target.checked)}
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("stockAlertsEnabledLabel")}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={defaultOptInNewUsers}
                onChange={(e) => setDefaultOptInNewUsers(e.target.checked)}
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("tgDefaultOptInLabel")}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={notifyRestock}
                onChange={(e) => setNotifyRestock(e.target.checked)}
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("tgStockNotifyRestockLabel")}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={notifyBackInStock}
                onChange={(e) => setNotifyBackInStock(e.target.checked)}
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("tgStockNotifyBackLabel")}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={notifyNewProduct}
                onChange={(e) => setNotifyNewProduct(e.target.checked)}
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("tgStockNotifyNewLabel")}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="tg-stock-min-added"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("stockAlertsMinAddedLabel")}
              </label>
              <input
                id="tg-stock-min-added"
                type="number"
                min={1}
                max={10000}
                value={minAdded}
                onChange={(e) => setMinAdded(e.target.value)}
                className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-xs text-[var(--ink)]"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="tg-stock-cooldown"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("stockAlertsCooldownLabel")}
              </label>
              <input
                id="tg-stock-cooldown"
                type="number"
                min={0}
                max={1440}
                value={cooldownMinutes}
                onChange={(e) => setCooldownMinutes(e.target.value)}
                className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-xs text-[var(--ink)]"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="tg-stock-digest"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("tgStockDigestLabel")}
              </label>
              <input
                id="tg-stock-digest"
                type="number"
                min={1}
                max={50}
                value={digestThreshold}
                onChange={(e) => setDigestThreshold(e.target.value)}
                className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-xs text-[var(--ink)]"
              />
            </div>
          </div>
        </section>

        {/* Card 4: Admin & Customer DM Notification Toggles */}
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)]">
              {t("tgNotificationsTitle")}
            </h3>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {t("tgNotificationsSubtitle")}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={notifyAdminsLowBalance}
                onChange={(e) => setNotifyAdminsLowBalance(e.target.checked)}
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("tgNotifyAdminLowBal")}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={notifyAdminsSupplierErrors}
                onChange={(e) =>
                  setNotifyAdminsSupplierErrors(e.target.checked)
                }
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("tgNotifyAdminSupplierErr")}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={notifyAdminsUnderpaid}
                onChange={(e) => setNotifyAdminsUnderpaid(e.target.checked)}
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("tgNotifyAdminUnderpaid")}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={notifyAdminsManualOrders}
                onChange={(e) => setNotifyAdminsManualOrders(e.target.checked)}
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("tgNotifyAdminManual")}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={notifyCustomersDelivery}
                onChange={(e) => setNotifyCustomersDelivery(e.target.checked)}
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("tgNotifyBuyerDelivery")}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={notifyCustomersWallet}
                onChange={(e) => setNotifyCustomersWallet(e.target.checked)}
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("tgNotifyBuyerWallet")}</span>
            </label>
          </div>

          <div className="flex justify-end pt-2 border-t border-[var(--border)]">
            <button
              type="submit"
              disabled={busy}
              className="min-h-11 px-5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              {t("tgSaveAllSettingsBtn")}
            </button>
          </div>
        </section>
      </form>

      {/* Card 5: Announcement Broadcaster */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
            <Megaphone size={18} weight="duotone" aria-hidden="true" />
            <span>{t("tgBroadcastTitle")}</span>
          </h3>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            {t("tgBroadcastSubtitle", {
              count: status?.stats.activeBotSubscribers ?? 0,
            })}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label
              htmlFor="tg-broadcast-en"
              className="block text-xs font-semibold text-[var(--ink)]"
            >
              {t("tgBroadcastEnLabel")}
            </label>
            <textarea
              id="tg-broadcast-en"
              rows={3}
              maxLength={3500}
              value={broadcastEn}
              onChange={(e) => setBroadcastEn(e.target.value)}
              placeholder="Write your announcement or promo message in English..."
              className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink)]"
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor="tg-broadcast-pt"
              className="block text-xs font-semibold text-[var(--ink)]"
            >
              {t("tgBroadcastPtLabel")}
            </label>
            <textarea
              id="tg-broadcast-pt"
              rows={3}
              maxLength={3500}
              value={broadcastPt}
              onChange={(e) => setBroadcastPt(e.target.value)}
              placeholder="Opcional: traducao em Portugues (BR)..."
              className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy || !status?.configured}
            onClick={() => handleBroadcast(true)}
            className="min-h-11 px-4 rounded-lg border border-[var(--border)] hover:border-[var(--violet-brand)] text-xs font-semibold text-[var(--ink)] disabled:opacity-50 cursor-pointer"
          >
            {t("tgBroadcastPreviewBtn")}
          </button>
          <button
            type="button"
            disabled={busy || !status?.configured}
            onClick={() => handleBroadcast(false)}
            className="min-h-11 px-5 inline-flex items-center gap-1.5 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            <PaperPlaneTilt size={14} weight="duotone" aria-hidden="true" />
            <span>{t("tgBroadcastSendBtn")}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
