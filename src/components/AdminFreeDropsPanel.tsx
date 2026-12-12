"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { getDropClaimUrl, MAX_DROP_GALLERY_BYTES } from "@/lib/telegram/free-drop-types";
import { MAX_MEDIA_BYTES } from "@/lib/telegram/channel-types";

type Upload = { filePath: string; fileName: string; fileSizeBytes: number };
type Media = Upload & { mediaType: "photo" | "video" };
type Draft = { title: string; preview: string; channelId: string; announcement: string; claimButtonText: string };
type Drop = Draft & Upload & {
  id: string;
  channelTitle: string;
  channelUsername: string;
  status: "draft" | "publishing" | "published" | "paused";
  galleryMedia: Media[];
  gallerySent: boolean;
  announcementMessageId: number | null;
};
type DropList = { drops: Drop[]; channels: { id: string; name: string }[]; botHandle: string };
const endpoint = "/api/admin/telegram/drops";
const emptyDraft: Draft = { title: "", preview: "", channelId: "", announcement: "", claimButtonText: "Get the free kit" };
const field = "min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-base text-[var(--ink)]";
const secondary = "inline-flex min-h-11 items-center rounded-lg border border-[var(--border)] px-3 text-sm font-semibold text-[var(--ink)] hover:border-[var(--violet-brand)] disabled:opacity-50";
const primary = "inline-flex min-h-11 items-center rounded-lg bg-[var(--violet-cta)] px-4 text-sm font-semibold text-white hover:bg-[var(--violet-cta-hover)] disabled:opacity-50";

async function getList(): Promise<DropList> {
  const response = await fetch(endpoint, { cache: "no-store" });
  if (!response.ok) throw new Error("Couldn’t load Free Drops. Try again.");
  return response.json();
}

async function post(body: object) {
  const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "Couldn’t save the change. Try again.");
}

async function upload(file: File, type: "document" | "auto" = "auto") {
  const body = new FormData();
  body.set("file", file);
  body.set("mediaType", type);
  const response = await fetch("/api/admin/telegram/channels/upload", { method: "POST", body });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) throw new Error(result?.error || `Couldn’t upload ${file.name}.`);
  return { filePath: result.mediaFilePath, fileName: result.mediaFileName, fileSizeBytes: result.mediaSizeBytes, mediaType: result.mediaType };
}

export function AdminFreeDropsPanel() {
  const [list, setList] = useState<DropList | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editing, setEditing] = useState<Drop | null>(null);
  const [download, setDownload] = useState<File | null>(null);
  const [media, setMedia] = useState<File[]>([]);
  const [savedMedia, setSavedMedia] = useState<Media[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState<{ drop: Drop; action: "publish" | "delete" } | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const downloadRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    void getList().then((data) => { if (mounted) setList(data); }, (failure: Error) => { if (mounted) setError(failure.message); });
    return () => { mounted = false; };
  }, []);

  function edit(drop: Drop | null) {
    setEditing(drop);
    setDraft(drop ? { title: drop.title, preview: drop.preview, announcement: drop.announcement, channelId: drop.channelId, claimButtonText: drop.claimButtonText } : emptyDraft);
    setDownload(null);
    setMedia([]);
    setSavedMedia(drop?.galleryMedia ?? []);
    if (downloadRef.current) downloadRef.current.value = "";
    if (drop) titleRef.current?.focus();
  }

  async function run(label: string, operation: () => Promise<void>) {
    setBusy(label);
    setError("");
    setNotice("");
    try { await operation(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Something went wrong. Try again."); }
    finally { setBusy(""); }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!download && !editing) return setError("Choose a download file first.");
    const channelId = draft.channelId || list?.channels[0]?.id;
    if (!channelId) return setError("Connect a channel before saving a drop.");
    if ((download?.size ?? 0) > MAX_MEDIA_BYTES) return setError("The download can be up to 25 MB.");
    if (media.length + savedMedia.length > 10 || media.reduce((total, file) => total + file.size, 0) + savedMedia.reduce((total, file) => total + file.fileSizeBytes, 0) > MAX_DROP_GALLERY_BYTES) {
      return setError("Choose up to 10 photos or videos, totaling no more than 40 MB.");
    }
    await run("Saving draft…", async () => {
      const file = download ? await upload(download, "document") : editing!;
      const galleryMedia = [...savedMedia];
      for (const item of media) {
        const uploaded = await upload(item);
        if (uploaded.mediaType !== "photo" && uploaded.mediaType !== "video") throw new Error(`Choose a photo or video for ${item.name}.`);
        galleryMedia.push(uploaded);
      }
      await post({ ...draft, channelId, action: editing ? "update" : "create", id: editing?.id,
        filePath: file.filePath, fileName: file.fileName, fileSizeBytes: file.fileSizeBytes, galleryMedia });
      setList(await getList());
      edit(null);
      setNotice("Draft saved. Publish it when you’re ready.");
    });
  }

  async function change(drop: Drop, action: "publish" | "delete" | "pause") {
    setConfirmation(null);
    await run(action === "publish" ? "Publishing to Telegram…" : "Saving changes…", async () => {
      try { await post({ action, id: drop.id, paused: drop.status === "published" }); }
      catch (failure) {
        const latest = await getList().catch(() => null);
        if (latest) setList(latest);
        throw failure;
      }
      setList(await getList());
      if (editing?.id === drop.id) edit(null);
      setNotice(action === "publish" ? "Drop published to Telegram." : action === "delete" ? "Draft removed." : drop.status === "published" ? "Claims paused." : "Claims reopened.");
    });
  }

  const locked = Boolean(busy);
  return (
    <section aria-labelledby="free-drops-heading" className="space-y-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6">
      <header>
        <h2 id="free-drops-heading" className="text-lg font-bold text-[var(--ink)]">Free Drops</h2>
        <p className="mt-1 max-w-prose text-sm text-[var(--ink-muted)]">Post a preview in Telegram. The bot checks channel membership before sending the download.</p>
      </header>
      {!list && !error && <p role="status" className="text-sm text-[var(--ink-muted)]">Loading drops…</p>}
      {!list && error && <button type="button" className={secondary} disabled={locked} onClick={() => void run("Loading…", async () => setList(await getList()))}>Reload drops</button>}
      {list && !list.channels.length && <p className="text-sm text-[var(--ink-muted)]">Connect and enable a public channel in the Channels tab to create a drop.</p>}
      {!!list?.channels.length && (
        <form onSubmit={save} className="space-y-4">
          <h3 className="font-semibold text-[var(--ink)]">{editing ? "Edit draft" : "New drop"}</h3>
          <fieldset disabled={locked} className="grid min-w-0 gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold text-[var(--ink)]">Drop title
              <input ref={titleRef} className={field} required maxLength={150} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-semibold text-[var(--ink)]">Telegram channel
              <select className={field} required value={draft.channelId || list.channels[0].id} onChange={(e) => setDraft({ ...draft, channelId: e.target.value })}>
                {list.channels.map((channel) => <option value={channel.id} key={channel.id}>{channel.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold text-[var(--ink)] sm:col-span-2">Channel announcement
              <textarea className={field} required rows={7} maxLength={3500} value={draft.announcement} onChange={(e) => setDraft({ ...draft, announcement: e.target.value })} aria-describedby="drop-format" />
              <span id="drop-format" className="font-normal text-[var(--ink-muted)]">Use **bold**, *italic*, or `code`. A shareable claim link is added automatically.</span>
            </label>
            <label className="grid gap-1 text-sm font-semibold text-[var(--ink)] sm:col-span-2">Download description
              <textarea className={field} required rows={2} maxLength={600} value={draft.preview} onChange={(e) => setDraft({ ...draft, preview: e.target.value })} />
              <span className="font-normal text-[var(--ink-muted)]">The bot shows this text alongside the download.</span>
            </label>
            <label className="grid min-w-0 gap-1 text-sm font-semibold text-[var(--ink)]">Private download
              <input ref={downloadRef} className={field} type="file" accept=".pdf,.zip,.txt,.csv,.json,.docx,.xlsx,.md" required={!editing} onChange={(e) => setDownload(e.target.files?.[0] ?? null)} />
              <span className="break-all font-normal text-[var(--ink-muted)]">{editing && !download ? `Current file: ${editing.fileName}` : "One document or ZIP, up to 25 MB."}</span>
            </label>
            <label className="grid gap-1 text-sm font-semibold text-[var(--ink)]">Claim button text
              <input className={field} required maxLength={64} value={draft.claimButtonText} onChange={(e) => setDraft({ ...draft, claimButtonText: e.target.value })} />
            </label>
            <div className="min-w-0 space-y-2 sm:col-span-2">
              <label className="grid gap-1 text-sm font-semibold text-[var(--ink)]">Announcement media (optional)
                <input className={field} type="file" accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm" multiple aria-describedby="drop-media-hint" onChange={(e) => {
                  setMedia((current) => [...current, ...Array.from(e.target.files ?? [])]);
                  e.target.value = "";
                }} />
              </label>
              <p id="drop-media-hint" className="text-sm text-[var(--ink-muted)]">Add up to 10 photos or videos, 40 MB total. The media appears above the announcement.</p>
              {!!(savedMedia.length || media.length) && <ul className="divide-y divide-[var(--border)]">
                {savedMedia.map((item, index) => <li key={`${item.filePath}-${index}`} className="flex items-center justify-between gap-3 text-sm text-[var(--ink)]"><span className="break-all">{item.fileName}</span><button type="button" className={secondary} aria-label={`Remove ${item.fileName}`} onClick={() => setSavedMedia(savedMedia.filter((_, i) => i !== index))}>Remove</button></li>)}
                {media.map((item, index) => <li key={`${item.name}-${index}`} className="flex items-center justify-between gap-3 text-sm text-[var(--ink)]"><span className="break-all">{item.name}</span><button type="button" className={secondary} aria-label={`Remove ${item.name}`} onClick={() => setMedia(media.filter((_, i) => i !== index))}>Remove</button></li>)}
              </ul>}
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={locked} className={primary}>Save draft</button>
            {editing && <button type="button" disabled={locked} className={secondary} onClick={() => edit(null)}>Cancel editing</button>}
          </div>
        </form>
      )}
      <div className="space-y-2 border-t border-[var(--border)] pt-4" aria-live="polite">
        {(busy || notice) && <p role="status" className="text-sm font-semibold text-[var(--ink)]">{busy || notice}</p>}
        {!!error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        {list && !list.drops.length && <p className="text-sm text-[var(--ink-muted)]">No drops yet.</p>}
        {list?.drops.map((drop) => {
          const isDraft = drop.status === "draft";
          const canEdit = isDraft && !drop.gallerySent;
          const claimUrl = getDropClaimUrl(list.botHandle, drop.id);
          return <div key={drop.id} className="border-b border-[var(--border)] py-3 last:border-b-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="break-words font-semibold text-[var(--ink)]">{drop.title}</h3>
                <p className="break-words text-sm text-[var(--ink-muted)]">{drop.channelTitle} · {drop.status === "draft" && drop.gallerySent ? "Media sent, announcement pending" : drop.status} · {drop.fileName}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {isDraft && <button type="button" className={primary} disabled={locked} onClick={() => setConfirmation({ drop, action: "publish" })}>Publish to Telegram</button>}
                {canEdit && <button type="button" className={secondary} disabled={locked} onClick={() => edit(drop)}>Edit</button>}
                {canEdit && <button type="button" className={secondary} disabled={locked} onClick={() => setConfirmation({ drop, action: "delete" })}>Remove draft</button>}
                {(drop.status === "published" || drop.status === "paused") && <button type="button" className={secondary} disabled={locked} onClick={() => void change(drop, "pause")}>{drop.status === "published" ? "Pause claims" : "Resume claims"}</button>}
              </div>
            </div>
            {drop.status === "published" && <div className="mt-2 flex flex-wrap items-center gap-x-3">
              <a className="inline-flex min-h-11 items-center text-sm underline text-[var(--ink)]" href={claimUrl} target="_blank" rel="noreferrer">Open claim link</a>
              <button type="button" className={secondary} disabled={locked} onClick={() => void run("Copying…", async () => { await navigator.clipboard.writeText(claimUrl); setNotice("Claim link copied."); })}>Copy claim link</button>
              {drop.announcementMessageId && <a className="inline-flex min-h-11 items-center text-sm underline text-[var(--ink)]" href={`https://t.me/${drop.channelUsername}/${drop.announcementMessageId}`} target="_blank" rel="noreferrer">Open channel post</a>}
            </div>}
            {confirmation?.drop.id === drop.id && <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Confirm action">
              <span className="text-sm text-[var(--ink)]">{confirmation.action === "publish" ? `Post to ${drop.channelTitle} now?` : "Remove this unpublished draft?"}</span>
              <button type="button" className={primary} disabled={locked} onClick={() => void change(drop, confirmation.action)}>{confirmation.action === "publish" ? "Publish now" : "Remove"}</button>
              <button type="button" className={secondary} disabled={locked} onClick={() => setConfirmation(null)}>Cancel</button>
            </div>}
          </div>;
        })}
      </div>
    </section>
  );
}
