"use client";

import { useState, type FormEvent } from "react";
import { Plus, Trash } from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { NetworkIcon } from "@/components/NetworkIcon";
import {
  PAYMENT_METHOD_PRESETS,
  type PaymentMethodDTO,
} from "@/lib/payments/presets";

export function AdminPaymentMethodsPanel({
  initialMethods,
}: {
  initialMethods: PaymentMethodDTO[];
}) {
  const t = useTranslations("admin");
  const [methods, setMethods] = useState<PaymentMethodDTO[]>(initialMethods);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Add form state
  const [selectedPreset, setSelectedPreset] = useState("");
  const [token, setToken] = useState("");
  const [network, setNetwork] = useState("");
  const [label, setLabel] = useState("");
  const [networkHint, setNetworkHint] = useState("");
  const [nowpaymentsCurrency, setNowpaymentsCurrency] = useState("");
  const [speedNote, setSpeedNote] = useState("~1-3 min");
  const [feeNote, setFeeNote] = useState("Low (~$0.05 - $0.20)");
  const [sortOrder, setSortOrder] = useState("70");
  const [enabledOnCreate, setEnabledOnCreate] = useState(true);
  const [creating, setCreating] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editHint, setEditHint] = useState("");
  const [editCurrency, setEditCurrency] = useState("");
  const [editSpeed, setEditSpeed] = useState("");
  const [editFee, setEditFee] = useState("");
  const [editSort, setEditSort] = useState("0");

  const activeCount = methods.filter((m) => m.enabled).length;

  const handlePresetChange = (presetId: string) => {
    setSelectedPreset(presetId);
    const preset = PAYMENT_METHOD_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setToken(preset.token);
    setNetwork(preset.network);
    setLabel(preset.label);
    setNetworkHint(preset.networkHint);
    setNowpaymentsCurrency(preset.nowpaymentsCurrency);
    setSpeedNote(preset.speedNote);
    setFeeNote(preset.feeNote);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    setCreating(true);

    try {
      const res = await fetch("/api/admin/payment-methods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          network,
          label,
          networkHint,
          nowpaymentsCurrency,
          speedNote,
          feeNote,
          sortOrder: Number(sortOrder) || 100,
          enabled: enabledOnCreate,
        }),
      });
      const data = (await res.json()) as {
        methods?: PaymentMethodDTO[];
        method?: PaymentMethodDTO;
        error?: string;
      };
      if (!res.ok || !data.methods) {
        setErrorMsg(data.error || "Failed to add payment method");
        return;
      }

      setMethods(data.methods);
      setSelectedPreset("");
      setToken("");
      setNetwork("");
      setLabel("");
      setNetworkHint("");
      setNowpaymentsCurrency("");
      setFeedback(`Added ${data.method?.label ?? "payment method"}.`);
    } catch {
      setErrorMsg("Failed to add payment method");
    } finally {
      setCreating(false);
    }
  };

  const handleToggleEnabled = async (m: PaymentMethodDTO) => {
    setBusyId(m.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/payment-methods", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: m.id, enabled: !m.enabled }),
      });
      const data = (await res.json()) as {
        methods?: PaymentMethodDTO[];
        error?: string;
      };
      if (!res.ok || !data.methods) {
        setErrorMsg(data.error || "Failed to update payment method");
        return;
      }
      setMethods(data.methods);
      setFeedback(
        `${m.label} ${!m.enabled ? "enabled" : "disabled"} across checkout & bot.`
      );
    } catch {
      setErrorMsg("Failed to update payment method");
    } finally {
      setBusyId(null);
    }
  };

  const startEdit = (m: PaymentMethodDTO) => {
    setEditingId(m.id);
    setEditLabel(m.label);
    setEditHint(m.networkHint);
    setEditCurrency(m.nowpaymentsCurrency);
    setEditSpeed(m.speedNote);
    setEditFee(m.feeNote);
    setEditSort(String(m.sortOrder));
    setErrorMsg(null);
    setFeedback(null);
  };

  const handleSaveEdit = async (e: FormEvent, id: string) => {
    e.preventDefault();
    setBusyId(id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/payment-methods", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          label: editLabel,
          networkHint: editHint,
          nowpaymentsCurrency: editCurrency,
          speedNote: editSpeed,
          feeNote: editFee,
          sortOrder: Number(editSort) || 0,
        }),
      });
      const data = (await res.json()) as {
        methods?: PaymentMethodDTO[];
        error?: string;
      };
      if (!res.ok || !data.methods) {
        setErrorMsg(data.error || "Failed to update payment method");
        return;
      }
      setMethods(data.methods);
      setEditingId(null);
      setFeedback("Payment method updated.");
    } catch {
      setErrorMsg("Failed to update payment method");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (m: PaymentMethodDTO) => {
    if (methods.length <= 1) return;
    setBusyId(m.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/payment-methods?id=${encodeURIComponent(m.id)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as {
        methods?: PaymentMethodDTO[];
        error?: string;
      };
      if (!res.ok || !data.methods) {
        setErrorMsg(data.error || "Failed to remove payment method");
        return;
      }
      setMethods(data.methods);
      if (editingId === m.id) setEditingId(null);
      setFeedback(`Removed ${m.label}.`);
    } catch {
      setErrorMsg("Failed to remove payment method");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--ink)]">
              {t("pmPanelTitle")}
            </h2>
            <p className="text-sm text-[var(--ink-muted)] mt-0.5">
              {t("pmPanelSubtitle")}
            </p>
          </div>
          <span className="px-3 py-1 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)] text-xs font-mono-code font-semibold text-[var(--ink)]">
            {t("pmSummary", { enabled: activeCount, total: methods.length })}
          </span>
        </div>

        {feedback && (
          <div className="rounded-lg border border-[#2DD4BF] bg-[var(--mint-bg)] px-3.5 py-2.5 text-sm font-medium text-[var(--mint-ink)]">
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-[var(--border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-sm font-medium text-[var(--danger)]"
          >
            {errorMsg}
          </div>
        )}

        <div className="space-y-3">
          {methods.map((m) => {
            const isEditing = editingId === m.id;
            const isLast = methods.length <= 1;
            return (
              <div
                key={m.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 text-[var(--ink)]">
                      <NetworkIcon network={m.network} />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-code font-bold text-sm text-[var(--ink)]">
                          {m.label}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-semibold ${
                            m.enabled
                              ? "bg-[var(--mint-bg)] text-[var(--mint-ink)]"
                              : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                          }`}
                        >
                          {m.enabled ? t("pmStatusActive") : t("pmStatusDisabled")}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[var(--surface-subtle)] font-mono-code text-xs text-[var(--ink-muted)]">
                          {m.nowpaymentsCurrency}
                        </span>
                        <span className="text-xs text-[var(--ink-muted)]">
                          #{m.sortOrder}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--ink-muted)] flex flex-wrap gap-x-3 gap-y-1">
                        <span>
                          {m.token} · {m.network}
                          {m.networkHint ? ` (${m.networkHint})` : ""}
                        </span>
                        <span>· {m.speedNote}</span>
                        <span>· {m.feeNote}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => handleToggleEnabled(m)}
                      className={`min-h-10 px-3.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                        m.enabled
                          ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[#8B5CF6]"
                          : "bg-[#7C3AED] hover:bg-[#6D28D9] text-white"
                      }`}
                    >
                      {m.enabled ? t("pmDisableAction") : t("pmEnableAction")}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() =>
                        isEditing ? setEditingId(null) : startEdit(m)
                      }
                      className="min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--ink)] hover:border-[#8B5CF6] cursor-pointer"
                    >
                      {isEditing ? t("pmCancelAction") : t("pmEditAction")}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === m.id || isLast}
                      title={isLast ? t("pmLastOneHint") : undefined}
                      onClick={() => handleDelete(m)}
                      className="min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--danger)] hover:border-[var(--danger)] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash size={14} weight="bold" aria-hidden="true" />
                      <span>{t("pmRemoveAction")}</span>
                    </button>
                  </div>
                </div>

                {isEditing && (
                  <form
                    onSubmit={(e) => handleSaveEdit(e, m.id)}
                    className="pt-3 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
                  >
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-[var(--ink)]">
                        {t("pmLabelLabel")}
                      </label>
                      <input
                        type="text"
                        required
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-[var(--ink)]">
                        {t("pmHintLabel")}
                      </label>
                      <input
                        type="text"
                        value={editHint}
                        onChange={(e) => setEditHint(e.target.value)}
                        className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-[var(--ink)]">
                        {t("pmCurrencyLabel")}
                      </label>
                      <input
                        type="text"
                        required
                        value={editCurrency}
                        onChange={(e) => setEditCurrency(e.target.value)}
                        className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] font-mono-code text-sm text-[var(--ink)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-[var(--ink)]">
                        {t("pmSpeedLabel")}
                      </label>
                      <input
                        type="text"
                        value={editSpeed}
                        onChange={(e) => setEditSpeed(e.target.value)}
                        className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-[var(--ink)]">
                        {t("pmFeeLabel")}
                      </label>
                      <input
                        type="text"
                        value={editFee}
                        onChange={(e) => setEditFee(e.target.value)}
                        className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-[var(--ink)]">
                        {t("pmSortLabel")}
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          min={0}
                          max={9999}
                          value={editSort}
                          onChange={(e) => setEditSort(e.target.value)}
                          className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] font-mono-code text-sm text-[var(--ink)]"
                        />
                        <button
                          type="submit"
                          disabled={busyId === m.id}
                          className="min-h-10 px-4 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold shrink-0 cursor-pointer"
                        >
                          {t("pmSaveAction")}
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
        <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
          <Plus size={18} weight="bold" aria-hidden="true" />
          <span>{t("pmAddTitle")}</span>
        </h3>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="pm-preset"
              className="block text-xs font-semibold text-[var(--ink)]"
            >
              {t("pmPresetLabel")}
            </label>
            <select
              id="pm-preset"
              value={selectedPreset}
              onChange={(e) => handlePresetChange(e.target.value)}
              className="w-full min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
            >
              <option value="">{t("pmPresetChoose")}</option>
              {PAYMENT_METHOD_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label} — {preset.networkHint} ({preset.nowpaymentsCurrency})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="pm-token"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("pmTokenLabel")}
              </label>
              <input
                id="pm-token"
                type="text"
                required
                placeholder="USDC"
                value={token}
                onChange={(e) => setToken(e.target.value.toUpperCase())}
                className="w-full min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="pm-network"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("pmNetworkLabel")}
              </label>
              <input
                id="pm-network"
                type="text"
                required
                placeholder="BEP20"
                value={network}
                onChange={(e) => setNetwork(e.target.value.toUpperCase())}
                className="w-full min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="pm-label"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("pmLabelLabel")}
              </label>
              <input
                id="pm-label"
                type="text"
                required
                placeholder="USDC BEP20"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="pm-np-currency"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("pmCurrencyLabel")}
              </label>
              <input
                id="pm-np-currency"
                type="text"
                required
                placeholder="usdcbsc"
                value={nowpaymentsCurrency}
                onChange={(e) =>
                  setNowpaymentsCurrency(e.target.value.toLowerCase())
                }
                className="w-full min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="pm-hint"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("pmHintLabel")}
              </label>
              <input
                id="pm-hint"
                type="text"
                placeholder="BNB Smart Chain"
                value={networkHint}
                onChange={(e) => setNetworkHint(e.target.value)}
                className="w-full min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="pm-speed"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("pmSpeedLabel")}
              </label>
              <input
                id="pm-speed"
                type="text"
                value={speedNote}
                onChange={(e) => setSpeedNote(e.target.value)}
                className="w-full min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="pm-fee"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("pmFeeLabel")}
              </label>
              <input
                id="pm-fee"
                type="text"
                value={feeNote}
                onChange={(e) => setFeeNote(e.target.value)}
                className="w-full min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="pm-sort"
                className="block text-xs font-semibold text-[var(--ink)]"
              >
                {t("pmSortLabel")}
              </label>
              <input
                id="pm-sort"
                type="number"
                min={0}
                max={9999}
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className="w-full min-h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-code text-sm text-[var(--ink)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={enabledOnCreate}
                onChange={(e) => setEnabledOnCreate(e.target.checked)}
                className="size-4 accent-[#7C3AED]"
              />
              <span>{t("pmEnabledOnCreate")}</span>
            </label>

            <button
              type="submit"
              disabled={creating}
              className="min-h-11 px-5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              {creating ? t("pmAddingButton") : t("pmAddButton")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
