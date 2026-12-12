"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { MAX_REQUIRED_CHANNELS, normalizeRequiredChannel, type RequiredChannel } from "@/lib/telegram/channel-types";

export function AdminRequiredChannels({ initialChannels, fromEnv }: {
  initialChannels: RequiredChannel[];
  fromEnv: boolean;
}) {
  const t = useTranslations("admin.requiredChannels");
  const [saved, setSaved] = useState(initialChannels);
  const [channels, setChannels] = useState(initialChannels);
  const [usingEnv, setUsingEnv] = useState(fromEnv);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const dirty = JSON.stringify(channels) !== JSON.stringify(saved);
  const atLimit = channels.length >= MAX_REQUIRED_CHANNELS;

  function add(event: FormEvent) {
    event.preventDefault();
    if (busy || atLimit) return;
    setFeedback("");
    const handle = normalizeRequiredChannel(input);
    if (!handle) return setError(t("invalid"));
    if (channels.some((channel) => channel.handle === handle)) return setError(t("duplicate"));
    setChannels([...channels, { handle, enabled: true }]);
    setInput("");
    setError("");
  }

  async function save() {
    setError("");
    setFeedback("");
    setBusy(true);
    try {
      const res = await fetch("/api/admin/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_required_channels", channels }),
      });
      const result = await res.json() as { requiredChannels?: RequiredChannel[]; error?: string };
      if (!res.ok || !result.requiredChannels) {
        setError(result.error || t("saveFailed"));
        return;
      }
      setSaved(result.requiredChannels);
      setChannels(result.requiredChannels);
      setUsingEnv(false);
      setFeedback(t("saved"));
    } catch {
      setError(t("saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="required-channels-title" className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6">
      <div>
        <h3 id="required-channels-title" className="text-base font-bold text-[var(--ink)]">{t("title")}</h3>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">{t("description")}</p>
        {usingEnv && <p className="mt-2 text-sm text-[var(--ink-muted)]">{t("fromEnv")}</p>}
      </div>
      {channels.length ? (
        <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
          {channels.map(({ handle, enabled }) => (
            <li key={handle} className="flex flex-wrap items-center justify-between gap-x-4 py-1 text-sm">
              <span dir="ltr" className="break-all font-mono text-[var(--ink)]">{handle}</span>
              <div className="flex flex-wrap items-center gap-x-4">
                <label className="inline-flex min-h-11 items-center gap-2 text-[var(--ink)]">
                  <input type="checkbox" checked={enabled} disabled={busy} aria-label={t("requireChannel", { handle })}
                    onChange={(event) => {
                      const checked = event.currentTarget.checked;
                      setChannels(channels.map((channel) => channel.handle === handle ? { handle, enabled: checked } : channel));
                      setFeedback("");
                      setError("");
                    }} />
                  {t("required")}
                </label>
                <button type="button" disabled={busy} aria-label={t("removeChannel", { handle })}
                  className="min-h-11 px-2 font-semibold text-[var(--danger)] hover:underline disabled:opacity-50"
                  onClick={() => {
                    setChannels(channels.filter((channel) => channel.handle !== handle));
                    setFeedback("");
                    setError("");
                  }}>
                  {t("remove")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-[var(--ink-muted)]">{t("empty")}</p>}
      <form onSubmit={add} className="space-y-1.5">
        <label htmlFor="required-channel-handle" className="text-sm font-semibold text-[var(--ink)]">{t("label")}</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input id="required-channel-handle" dir="ltr" type="text" maxLength={80} autoComplete="off" autoCapitalize="none" spellCheck={false}
            value={input} onChange={(event) => setInput(event.currentTarget.value)} disabled={busy || atLimit}
            placeholder="@ChannelName" aria-describedby="required-channel-hint"
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-base text-[var(--ink)] placeholder:text-[var(--ink-muted)]" />
          <button type="submit" disabled={busy || atLimit || !input.trim()}
            className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm font-semibold text-[var(--ink)] hover:border-[var(--violet-brand)] disabled:opacity-50">
            {t("add")}
          </button>
        </div>
        <p id="required-channel-hint" className="text-sm text-[var(--ink-muted)]">{atLimit ? t("limit", { count: MAX_REQUIRED_CHANNELS }) : t("hint")}</p>
      </form>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={busy || (!dirty && !usingEnv) || Boolean(input.trim()) || channels.length > MAX_REQUIRED_CHANNELS}
          className="min-h-11 rounded-lg bg-[var(--violet-cta)] px-4 text-sm font-semibold text-white hover:bg-[var(--violet-cta-hover)] disabled:opacity-50">
          {busy ? t("saving") : t("save")}
        </button>
        {dirty && !busy && <span className="text-sm text-[var(--ink-muted)]">{t("unsaved")}</span>}
      </div>
      {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
      <p role="status" className="empty:hidden text-sm text-[var(--ink)]">{feedback}</p>
    </section>
  );
}
