"use client";

import { createElement, Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { getDropAnnouncementParts, getDropCaptionLength, getDropChannelMessageIds, getDropClaimUrl, MAX_DROP_CAPTION_LENGTH, MAX_DROP_CLAIM_WINDOW_MINUTES, MAX_DROP_GALLERY_BYTES, type DropVideoMetadata } from "@/lib/telegram/free-drop-types";
import { MAX_MEDIA_BYTES, MAX_PHOTO_BYTES } from "@/lib/telegram/channel-types";

const imageExtension = /\.(jpe?g|png|webp|gif)$/i;
const videoExtension = /\.mp4$/i;
const formattingHint = "Use **bold**, *italic*, `code`, __underline__, or ~~strikethrough~~.";

type Upload = { filePath: string; fileName: string; fileSizeBytes: number };
type Media = Upload & { mediaType: "photo" | "video"; videoMetadata?: DropVideoMetadata };
type Draft = { title: string; preview: string; channelId: string; announcement: string; claimButtonText: string; claimWindow: string };
type Drop = Omit<Draft, "claimWindow"> & Upload & {
  claimWindowMinutes: number | null;
  expiresAt: string | null;
  id: string;
  channelTitle: string;
  channelUsername: string;
  status: "draft" | "publishing" | "published" | "paused" | "deleting";
  publishedMessageIds: number[] | null;
  galleryMedia: Media[];
  gallerySent: boolean;
  announcementMessageId: number | null;
};
type DropList = { drops: Drop[]; channels: { id: string; name: string }[]; botHandle: string };
const endpoint = "/api/admin/telegram/drops";
const emptyDraft: Draft = { title: "", preview: "", channelId: "", announcement: "", claimButtonText: "Get the free kit", claimWindow: "" };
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

type UploadResult = Upload & { mediaType: "photo" | "video" | "document" };
type SelectedFile = { id: number; file: File };
type UploadState =
  | { phase: "upload"; percent?: number }
  | { phase: "error"; message: string }
  | { phase: "ready"; result: UploadResult };
type SaveStatus =
  | { phase: "save" }
  | { phase: "error"; message: string }
  | { phase: "saved" };

const uploadEndpoint = "/api/admin/telegram/channels/upload";

function upload(file: File, type: "document" | "auto", signal: AbortSignal, onProgress: (percent?: number) => void) {
  return new Promise<UploadResult>((resolve, reject) => {
    const body = new FormData();
    body.set("file", file);
    body.set("mediaType", type);

    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    signal.addEventListener("abort", abort, { once: true });
    request.onloadend = () => signal.removeEventListener("abort", abort);
    const fail = (detail?: string) => reject(new Error(`Couldn’t upload ${file.name}. ${detail || "Check your connection and try again."}`));
    request.upload.onprogress = ({ lengthComputable, loaded, total }) => {
      onProgress(lengthComputable && total > 0 ? Math.min(100, Math.floor(100 * loaded / total)) : undefined);
    };
    request.upload.onload = () => onProgress(100);
    request.onerror = () => fail();
    request.onabort = () => fail("The upload was interrupted. Try again.");
    request.onload = () => {
      const result = request.response;
      if (request.status < 200 || request.status >= 300 || !result?.ok) {
        return fail(result?.error || `The server returned status ${request.status}. Try again.`);
      }
      resolve({ filePath: result.mediaFilePath, fileName: result.mediaFileName, fileSizeBytes: result.mediaSizeBytes, mediaType: result.mediaType });
    };
    request.open("POST", uploadEndpoint);
    request.responseType = "json";
    request.send(body);
  });
}

function AttachmentStatus({ fileName, state }: { fileName: string; state: UploadState }) {
  if (state.phase === "ready") return <p role="status" className="text-xs text-[var(--ink-muted)]">Uploaded</p>;
  if (state.phase === "error") return <p role="alert" className="text-sm text-[var(--danger)] [overflow-wrap:anywhere]">{state.message}</p>;
  const label = state.percent === 100 ? "Checking file…" : "Uploading…";
  return (
    <div className="space-y-1">
      <div className="flex justify-between gap-2 text-xs text-[var(--ink-muted)]">
        <span role="status">{label}</span>
        {state.percent !== undefined && <span aria-hidden="true" className="tabular-nums">{state.percent}%</span>}
      </div>
      <progress max={100} value={state.percent} aria-label={`${label} ${fileName}`}
        className="block h-2 w-full overflow-hidden rounded-full accent-[var(--violet-cta)] [&::-webkit-progress-bar]:bg-[var(--border)] [&::-webkit-progress-value]:bg-[var(--violet-cta)] [&::-moz-progress-bar]:bg-[var(--violet-cta)]" />
    </div>
  );
}

function GalleryPreview({ file, src, name, video, autoPlay, onVideoMetadata }: {
  file?: File;
  src?: string;
  name: string;
  video: boolean;
  autoPlay: boolean;
  onVideoMetadata: (metadata: DropVideoMetadata) => void;
}) {
  const [localSrc, setLocalSrc] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setLocalSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const previewSrc = src || localSrc;
  if (failed) return <p className="break-words p-3 text-sm text-[var(--ink-muted)]">Can’t preview {name} in this browser.</p>;
  if (!previewSrc) return null;

  return video ? (
    <video
      src={previewSrc} controls muted autoPlay={autoPlay} playsInline preload="metadata" aria-label={name}
      className="block h-auto max-h-[min(60svh,32rem)] w-full self-center object-contain"
      onLoadedMetadata={({ currentTarget: player }) => {
        if (!player.videoWidth || !player.videoHeight) return;
        onVideoMetadata({
          width: player.videoWidth,
          height: player.videoHeight,
          duration: Number.isFinite(player.duration) ? Math.ceil(player.duration) : undefined,
        });
      }}
      onError={() => setFailed(true)}
    />
  ) : (
    <img src={previewSrc} alt={name} onError={() => setFailed(true)} className="max-h-64 w-full object-contain" />
  );
}

export function AdminFreeDropsPanel() {
  const [list, setList] = useState<DropList | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editing, setEditing] = useState<Drop | null>(null);
  const [download, setDownload] = useState<SelectedFile | null>(null);
  const [downloadError, setDownloadError] = useState("");
  const [media, setMedia] = useState<SelectedFile[]>([]);
  const [uploads, setUploads] = useState<Record<number, UploadState>>({});
  const activeUploads = useRef(new Map<number, AbortController>());
  const [mediaError, setMediaError] = useState("");
  const nextMediaId = useRef(0);
  const videoMetadata = useRef(new Map<string | number, DropVideoMetadata>());
  const [autoPlayPreview, setAutoPlayPreview] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setAutoPlayPreview(!preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  const [savedMedia, setSavedMedia] = useState<Media[]>([]);
  const [busy, setBusy] = useState("");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>();
  const saving = saveStatus?.phase === "save";
  const uploadStates = Object.values(uploads);
  const uploading = uploadStates.some((state) => state.phase === "upload");
  const uploadFailed = uploadStates.some((state) => state.phase === "error");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState<{ drop: Drop; action: "publish" | "delete"; channelPostRemoved?: boolean } | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const downloadRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    void getList().then((data) => { if (mounted) setList(data); }, (failure: Error) => { if (mounted) setError(failure.message); });
    return () => { mounted = false; };
  }, []);

  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const deadlines = list?.drops.flatMap((drop) => drop.expiresAt ? [Date.parse(drop.expiresAt)] : []) ?? [];
    const next = Math.min(...deadlines.filter((deadline) => deadline > now));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(next - Date.now(), 86_400_000)));
    return () => window.clearTimeout(timer);
  }, [list, now]);

  useEffect(() => {
    const requests = activeUploads.current;
    return () => requests.forEach((request) => request.abort());
  }, []);

  function discardUpload(id: number) {
    activeUploads.current.get(id)?.abort();
    const state = uploads[id];
    if (state?.phase === "ready") {
      void fetch(uploadEndpoint, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filePath: state.result.filePath }),
      }).catch(() => undefined);
    }
    setUploads((current) => {
      const remaining = { ...current };
      delete remaining[id];
      return remaining;
    });
    videoMetadata.current.delete(id);
  }

  function startUpload({ id, file }: SelectedFile, type: "document" | "auto") {
    const request = new AbortController();
    activeUploads.current.set(id, request);
    const update = (state: UploadState) => {
      if (!request.signal.aborted) setUploads((current) => ({ ...current, [id]: state }));
    };
    update({ phase: "upload", percent: 0 });
    void upload(file, type, request.signal, (percent) => update({ phase: "upload", percent }))
      .then((result) => update({ phase: "ready", result }), (failure: Error) => update({ phase: "error", message: failure.message }))
      .finally(() => activeUploads.current.delete(id));
  }

  function selectDownload(file: File | undefined) {
    if (!file) return;
    if (!file.size || file.size > MAX_MEDIA_BYTES) return setDownloadError("Choose a non-empty download file up to 25 MB.");
    if (download) discardUpload(download.id);
    const item = { id: nextMediaId.current++, file };
    setDownload(item);
    setDownloadError("");
    startUpload(item, "document");
  }

  function edit(drop: Drop | null, saved = false) {
    if (!saved) {
      if (download) discardUpload(download.id);
      media.forEach(({ id }) => discardUpload(id));
    }
    setUploads({});
    setEditing(drop);
    setDraft(drop ? {
      title: drop.title, preview: drop.preview, announcement: drop.announcement, channelId: drop.channelId,
      claimButtonText: drop.claimButtonText, claimWindow: drop.claimWindowMinutes?.toString() ?? "",
    } : emptyDraft);
    setDownload(null);
    setDownloadError("");
    setMedia([]);
    videoMetadata.current.clear();
    setMediaError("");
    setSaveStatus(undefined);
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
    if (busy || saving || uploading || uploadFailed) return;
    setError("");
    setNotice("");
    const saveError = (message: string) => setSaveStatus({ phase: "error", message });
    if (!download && !editing) return saveError("Choose a download file first.");
    const channelId = draft.channelId || list?.channels[0]?.id;
    if (!channelId) return saveError("Connect a channel before saving a drop.");
    if (captionTooLong) return saveError("Shorten the announcement so the caption, claim link, and any deadline fit within 1,024 characters.");
    const claimWindowMinutes = draft.claimWindow ? Number(draft.claimWindow) : null;
    if (claimWindowMinutes !== null && (!Number.isInteger(claimWindowMinutes) || claimWindowMinutes < 1 || claimWindowMinutes > MAX_DROP_CLAIM_WINDOW_MINUTES)) {
      return saveError("Enter a whole number of minutes, from 1 minute to 30 days.");
    }

    const downloadUpload = download && uploads[download.id];
    const file = downloadUpload?.phase === "ready" ? downloadUpload.result : editing;
    if (!file) return saveError("Upload a download file before saving.");

    try {
      const galleryMedia = savedMedia.map((item) => ({
        ...item,
        videoMetadata: videoMetadata.current.get(item.filePath) ?? item.videoMetadata,
      }));
      for (const { id, file: item } of media) {
        const state = uploads[id];
        if (state?.phase !== "ready") return saveError(`Wait for ${item.name} to upload before saving.`);
        const uploaded = state.result;
        if (uploaded.mediaType !== "photo" && uploaded.mediaType !== "video") throw new Error(`Choose a photo or video for ${item.name}.`);
        galleryMedia.push({ ...uploaded, mediaType: uploaded.mediaType, videoMetadata: videoMetadata.current.get(id) });
      }
      setSaveStatus({ phase: "save" });
      const { title, preview, announcement, claimButtonText } = draft;
      await post({ title, preview, announcement, claimButtonText, claimWindowMinutes, channelId, action: editing ? "update" : "create", id: editing?.id,
        filePath: file.filePath, fileName: file.fileName, fileSizeBytes: file.fileSizeBytes, galleryMedia });
    } catch (failure) {
      saveError(failure instanceof Error ? failure.message : "Couldn’t save the draft. Try again.");
      return;
    }

    try {
      setList(await getList());
    } catch {
      setError("The draft was saved. Reload the page to refresh the list.");
    }
    edit(null, true);
    setSaveStatus({ phase: "saved" });
  }

  async function change(drop: Drop, action: "publish" | "delete" | "pause", channelPostRemoved?: boolean) {
    setConfirmation(null);
    await run(action === "publish" ? "Publishing to Telegram…" : action === "delete" ? "Deleting drop…" : "Saving changes…", async () => {
      try { await post({ action, id: drop.id, paused: drop.status === "published", channelPostRemoved }); }
      catch (failure) {
        const latest = await getList().catch(() => null);
        if (latest) setList(latest);
        throw failure;
      }
      setList(await getList());
      if (editing?.id === drop.id) edit(null);
      setNotice(action === "publish" ? "Drop published to Telegram." : action === "delete" ? "Drop deleted." : drop.status === "published" ? "Claims paused." : "Claims reopened.");
    });
  }

  function selectMedia(files: File[]) {
    if (!files.length) return;
    if (files.some((file) => !imageExtension.test(file.name) && !videoExtension.test(file.name))) {
      return setMediaError("Choose JPG, PNG, WebP, or GIF photos. Export videos as MP4 for Telegram playback.");
    }
    if (files.some((file) => !file.size || file.size > (videoExtension.test(file.name) ? MAX_MEDIA_BYTES : MAX_PHOTO_BYTES))) {
      return setMediaError("Choose non-empty files. Each photo can be up to 10 MB and each video up to 25 MB.");
    }
    const selected = [...media.map(({ file }) => file), ...files];
    const totalBytes = selected.reduce((total, file) => total + file.size, 0)
      + savedMedia.reduce((total, item) => total + item.fileSizeBytes, 0);
    if (selected.length + savedMedia.length > 10 || totalBytes > MAX_DROP_GALLERY_BYTES) {
      return setMediaError("Choose up to 10 photos or videos, totaling no more than 40 MB.");
    }
    const added = files.map((file) => ({ id: nextMediaId.current++, file }));
    setMedia([...media, ...added]);
    setMediaError("");
    added.forEach((item) => startUpload(item, "auto"));
  }

  const locked = Boolean(busy) || saving;
  const selectedChannel = list?.channels.find((channel) => channel.id === draft.channelId) ?? list?.channels[0];
  const gallery = [
    ...savedMedia.map((item, index) => ({
      key: `saved-${item.filePath}-${index}`,
      name: item.fileName,
      videoMetadataKey: item.filePath,
      src: `/api/admin/telegram/channels/media/${encodeURIComponent(item.filePath)}`,
      video: item.mediaType === "video",
      remove: () => setSavedMedia((items) => items.filter((_, i) => i !== index)),
    })),
    ...media.map(({ id, file }) => ({
      key: `local-${id}`,
      name: file.name,
      videoMetadataKey: id,
      file,
      video: videoExtension.test(file.name),
      remove: () => {
        discardUpload(id);
        setMedia((items) => items.filter((item) => item.id !== id));
      },
    })),
  ];
  const album = gallery.length > 1;
  const hasCaption = gallery.length > 0;
  const videoAlbum = album && gallery.some((item) => item.video);
  const claimLabel = draft.claimButtonText.trim();
  const previewClaimUrl = list && getDropClaimUrl(list.botHandle, editing?.id ?? "00000000-0000-0000-0000-000000000000");
  const captionLength = getDropCaptionLength(draft.announcement.trim(), album ? claimLabel : previewClaimUrl ?? "", Boolean(draft.claimWindow));
  const captionTooLong = hasCaption && captionLength > MAX_DROP_CAPTION_LENGTH;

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
        <form onSubmit={save} className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-x-6">
          <h3 className="font-semibold text-[var(--ink)] lg:col-span-2">{editing ? "Edit draft" : "New drop"}</h3>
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
              <textarea className={field} required rows={7} maxLength={3500} value={draft.announcement} onChange={(e) => setDraft({ ...draft, announcement: e.target.value })}
                aria-describedby={hasCaption ? "drop-format drop-caption-limit" : "drop-format"} aria-invalid={captionTooLong || undefined} />
              <span id="drop-format" className="font-normal text-[var(--ink-muted)]">{formattingHint} A shareable claim link is added automatically.</span>
              {hasCaption && <span id="drop-caption-limit" className={`font-normal tabular-nums ${captionTooLong ? "text-[var(--danger)]" : "text-[var(--ink-muted)]"}`}>
                {captionLength.toLocaleString("en-US")} / 1,024 caption characters, including the claim link{draft.claimWindow ? " and deadline" : ""}{captionTooLong ? ". Shorten the announcement." : "."}
              </span>}
            </label>
            <label className="grid gap-1 text-sm font-semibold text-[var(--ink)] sm:col-span-2">Download description
              <textarea className={field} required rows={2} maxLength={600} value={draft.preview} onChange={(e) => setDraft({ ...draft, preview: e.target.value })} aria-describedby="drop-download-format" />
              <span id="drop-download-format" className="font-normal text-[var(--ink-muted)]">The bot shows this text with the download. {formattingHint}</span>
            </label>
            <div className="min-w-0 space-y-2">
              <p className="text-sm font-semibold text-[var(--ink)]">Private download</p>
              <div>
                <input id="drop-download" ref={downloadRef} className="peer sr-only" type="file" accept=".pdf,.zip,.txt,.csv,.json,.docx,.xlsx,.md"
                  aria-describedby="drop-download-hint" onChange={(e) => { selectDownload(e.target.files?.[0]); e.target.value = ""; }} />
                <label htmlFor="drop-download" className={`${secondary} cursor-pointer bg-[var(--bg)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--violet-cta)] peer-disabled:pointer-events-none peer-disabled:opacity-50`}>
                  {download || editing ? "Replace download" : "Choose download"}
                </label>
              </div>
              <p id="drop-download-hint" className="text-sm text-[var(--ink-muted)]">One document or ZIP, up to 25 MB. Upload starts when selected.</p>
              {downloadError && <p role="alert" className="text-sm text-[var(--danger)]">{downloadError}</p>}
              {download ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 text-sm text-[var(--ink)] [overflow-wrap:anywhere]">{download.file.name}</p>
                    {uploads[download.id]?.phase === "error" && <button type="button" className={`${secondary} shrink-0`} onClick={() => startUpload(download, "document")}>Retry</button>}
                    <button type="button" className={`${secondary} shrink-0`} aria-label={`Remove ${download.file.name}`} onClick={() => { discardUpload(download.id); setDownload(null); setDownloadError(""); }}>Remove</button>
                  </div>
                  {uploads[download.id] && <AttachmentStatus fileName={download.file.name} state={uploads[download.id]} />}
                </div>
              ) : editing && <p className="text-sm text-[var(--ink-muted)] [overflow-wrap:anywhere]">Saved file · {editing.fileName}</p>}
            </div>
            <label className="grid gap-1 text-sm font-semibold text-[var(--ink)]">{album ? "Claim link text" : "Claim button text"}
              <input className={field} required maxLength={64} value={draft.claimButtonText} onChange={(e) => setDraft({ ...draft, claimButtonText: e.target.value })} />
              {album && <span className="font-normal text-[var(--ink-muted)]">Telegram puts the claim link in the album caption.</span>}
            </label>
            <label className="grid gap-1 text-sm font-semibold text-[var(--ink)]">Claim window (minutes)
              <input className={field} type="number" min={1} max={MAX_DROP_CLAIM_WINDOW_MINUTES} step={1} value={draft.claimWindow} placeholder="No deadline"
                aria-describedby="drop-claim-window-hint" onChange={(e) => setDraft({ ...draft, claimWindow: e.target.value })} />
              <span id="drop-claim-window-hint" className="font-normal text-[var(--ink-muted)]">Starts when you publish. Enter 60 for one hour, or leave blank for no deadline.</span>
            </label>
            <div className="min-w-0 space-y-2 sm:col-span-2">
              <p className="text-sm font-semibold text-[var(--ink)]">Announcement media (optional)</p>
              <div>
                <input id="drop-media" className="peer sr-only" type="file" accept=".jpg,.jpeg,.png,.webp,.gif,.mp4" multiple aria-describedby="drop-media-hint" onChange={(e) => {
                  selectMedia(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }} />
                <label htmlFor="drop-media" className={`${secondary} cursor-pointer bg-[var(--bg)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--violet-cta)] peer-disabled:pointer-events-none peer-disabled:opacity-50`}>
                  Add photos or videos
                </label>
              </div>
              <p id="drop-media-hint" className="text-sm text-[var(--ink-muted)]">Add up to 10 photos or MP4 videos, 40 MB total. Uploads start as soon as you select the files.</p>
              {mediaError && <p role="alert" className="text-sm text-[var(--danger)]">{mediaError}</p>}
              <p role="status" className="text-sm font-semibold text-[var(--ink)]">
                {gallery.length > 0 && `${gallery.length} of 10 attached`}
              </p>
              {gallery.length > 0 && <ul className="divide-y divide-[var(--border)]">
                {gallery.map((item) => {
                  const selected = "file" in item ? { id: item.videoMetadataKey, file: item.file } : null;
                  const state = selected ? uploads[selected.id] : undefined;
                  return (
                    <li key={item.key} className="space-y-2 py-2 text-sm text-[var(--ink)]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{item.name}</span>
                        {selected && state?.phase === "error" && <button type="button" className={`${secondary} shrink-0`} onClick={() => startUpload(selected, "auto")}>Retry</button>}
                        <button type="button" className={`${secondary} shrink-0`} aria-label={`Remove ${item.name}`} onClick={() => { item.remove(); setMediaError(""); }}>Remove</button>
                      </div>
                      {state && <AttachmentStatus fileName={item.name} state={state} />}
                    </li>
                  );
                })}
              </ul>}
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button type="submit" className={primary} disabled={uploading || uploadFailed}>Save draft</button>
              {editing && <button type="button" className={secondary} onClick={() => edit(null)}>Cancel editing</button>}
              <a href="#drop-channel-preview" className="inline-flex min-h-11 items-center px-2 text-sm text-[var(--ink)] underline lg:hidden">View preview</a>
            </div>
            <div className="space-y-2 sm:col-span-2 empty:hidden">
              {uploading && <p role="status" className="text-sm text-[var(--ink-muted)]">You can keep editing while files upload.</p>}
              {uploadFailed && !uploading && <p className="text-sm text-[var(--ink-muted)]">Retry or remove failed uploads to save the draft.</p>}
              {saveStatus?.phase === "save" && <p role="status" className="text-sm font-semibold text-[var(--ink)]">Saving draft…</p>}
              {saveStatus?.phase === "error" && <p role="alert" className="text-sm text-[var(--danger)] [overflow-wrap:anywhere]">{saveStatus.message}</p>}
              {saveStatus?.phase === "saved" && <p role="status" className="text-sm font-semibold text-[var(--ink)]">Draft saved. Publish it when you’re ready.</p>}
            </div>
          </fieldset>
          <aside aria-labelledby="drop-channel-preview" className="min-w-0 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 sm:p-4">
            <header>
              <h4 id="drop-channel-preview" className="font-semibold text-[var(--ink)]">Telegram post preview</h4>
              <p className="break-words text-sm text-[var(--ink-muted)]">{selectedChannel?.name}</p>
              {videoAlbum && <p className="mt-1 text-sm text-[var(--ink-muted)]">Side-by-side video tiles play on click in Telegram Desktop.</p>}
            </header>
            <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]">
              {gallery.length > 0 && (
                <div aria-label="Announcement media" role="group" className={`grid gap-1 bg-[var(--surface-subtle)] ${album ? "grid-cols-2" : "grid-cols-1"}`}>
                  {gallery.map(({ key, videoMetadataKey, remove: _remove, ...item }) => (
                    <GalleryPreview key={key} {...item}
                      autoPlay={autoPlayPreview && !album && item.video}
                      onVideoMetadata={(metadata) => videoMetadata.current.set(videoMetadataKey, metadata)} />
                  ))}
                </div>
              )}
              <div className="space-y-3 p-3 [overflow-wrap:anywhere]">
                <div className="whitespace-pre-wrap" dir="auto">
                  {draft.announcement.trim() ? Array.from(getDropAnnouncementParts(draft.announcement.trim()), ({ text, tag }, index) => (
                    tag ? createElement(tag, { key: index }, text) : <Fragment key={index}>{text}</Fragment>
                  )) : <span className="text-[var(--ink-muted)]">Your announcement will appear here.</span>}
                </div>
                {Number(draft.claimWindow) > 0 && <p className="text-[var(--ink-muted)]">Claim deadline · {draft.claimWindow} min after publishing</p>}
                {album ? <p className="font-semibold underline underline-offset-2" dir="auto">{claimLabel || "Claim link"}</p> : (
                  <p className="text-[var(--ink-muted)]">{editing ? previewClaimUrl : "A shareable claim link appears here after saving."}</p>
                )}
              </div>
            </div>
            {!album && <div className="flex min-h-11 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-center text-sm font-semibold text-[var(--ink)] [overflow-wrap:anywhere]" dir="auto">
              {claimLabel || "Claim button"}
            </div>}
          </aside>
        </form>
      )}
      <div className="space-y-2 border-t border-[var(--border)] pt-4" aria-live="polite">
        {(busy || notice) && <p role="status" className="text-sm font-semibold text-[var(--ink)]">{busy || notice}</p>}
        {!!error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        {list && !list.drops.length && <p className="text-sm text-[var(--ink-muted)]">No drops yet.</p>}
        {list?.drops.map((drop) => {
          const isDraft = drop.status === "draft";
          const canEdit = isDraft && !drop.gallerySent;
          const expired = Boolean(drop.expiresAt && Date.parse(drop.expiresAt) <= now);
          const claimUrl = getDropClaimUrl(list.botHandle, drop.id);
          const channelUrl = `https://t.me/${drop.channelUsername}`;
          const channelPostUrl = drop.announcementMessageId ? `${channelUrl}/${drop.announcementMessageId}` : channelUrl;
          const channelMessageIds = getDropChannelMessageIds(drop);
          const needsManualRemoval = channelMessageIds === null;
          const hasChannelPost = needsManualRemoval || channelMessageIds.length > 0;
          return <div key={drop.id} className="border-b border-[var(--border)] py-3 last:border-b-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="break-words font-semibold text-[var(--ink)]">{drop.title}</h3>
                <p className="break-words text-sm text-[var(--ink-muted)]">{drop.channelTitle} · {drop.status === "deleting" ? "Deletion pending · claims closed" : expired ? "expired" : isDraft && drop.gallerySent ? "Media sent, announcement pending" : drop.status} · {drop.fileName}</p>
                {drop.expiresAt && <p className="text-sm text-[var(--ink-muted)]">{expired ? "Closed" : "Claims close"} <time dateTime={drop.expiresAt}>{new Date(drop.expiresAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time></p>}
                {isDraft && drop.claimWindowMinutes && <p className="text-sm text-[var(--ink-muted)]">Claim window · {drop.claimWindowMinutes} min</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {isDraft && <button type="button" className={primary} disabled={locked} onClick={() => setConfirmation({ drop, action: "publish" })}>Publish to Telegram</button>}
                {canEdit && <button type="button" className={secondary} disabled={locked} onClick={() => edit(drop)}>Edit</button>}
                {!expired && (drop.status === "published" || drop.status === "paused") && <button type="button" className={secondary} disabled={locked} onClick={() => void change(drop, "pause")}>{drop.status === "published" ? "Pause claims" : "Resume claims"}</button>}
                {drop.status !== "publishing" && <button type="button" className={secondary} disabled={locked} onClick={() => setConfirmation({ drop, action: "delete" })}>{isDraft && !drop.gallerySent ? "Remove draft" : drop.status === "deleting" ? "Finish deleting" : "Delete drop"}</button>}
              </div>
            </div>
            {(drop.announcementMessageId || (drop.status === "published" && !expired)) && <div className="mt-2 flex flex-wrap items-center gap-x-3">
              {drop.status === "published" && !expired && <>
                <a className="inline-flex min-h-11 items-center text-sm underline text-[var(--ink)]" href={claimUrl} target="_blank" rel="noreferrer">Open claim link</a>
                <button type="button" className={secondary} disabled={locked} onClick={() => void run("Copying…", async () => { await navigator.clipboard.writeText(claimUrl); setNotice("Claim link copied."); })}>Copy claim link</button>
              </>}
              {drop.announcementMessageId && <a className="inline-flex min-h-11 items-center text-sm underline text-[var(--ink)]" href={`https://t.me/${drop.channelUsername}/${drop.announcementMessageId}`} target="_blank" rel="noreferrer">Open channel post</a>}
            </div>}
            {confirmation?.drop.id === drop.id && <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Confirm action">
              <p className="w-full text-sm text-[var(--ink)]">{confirmation.action === "publish"
                ? `Post to ${drop.channelTitle} now?${drop.claimWindowMinutes ? ` Claims close after ${drop.claimWindowMinutes} min.` : ""}`
                : !hasChannelPost ? "Permanently remove this draft?"
                  : needsManualRemoval ? "This older drop has incomplete Telegram message IDs. Remove its post and attachments in Telegram first."
                    : "Permanently remove the Telegram post, close claims, and delete this drop?"}</p>
              {confirmation.action === "delete" && hasChannelPost && (
                <div className="w-full text-sm text-[var(--ink-muted)]">
                  {!needsManualRemoval && <p>Telegram lets bots delete messages sent within the last 48 hours.</p>}
                  <a className="inline-flex min-h-11 items-center underline" href={channelPostUrl} target="_blank" rel="noreferrer">{drop.announcementMessageId ? "Open channel post" : "Open Telegram channel"}</a>
                  <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-[var(--ink)]">
                    <input type="checkbox" checked={Boolean(confirmation.channelPostRemoved)} disabled={locked}
                      onChange={(event) => setConfirmation({ ...confirmation, channelPostRemoved: event.target.checked })} />
                    I already removed this post in Telegram
                  </label>
                </div>
              )}
              <button type="button" className={primary}
                disabled={locked || (confirmation.action === "delete" && needsManualRemoval && !confirmation.channelPostRemoved)}
                onClick={() => void change(drop, confirmation.action, confirmation.channelPostRemoved)}>{confirmation.action === "publish" ? "Publish now" : "Delete drop"}</button>
              <button type="button" className={secondary} disabled={locked} onClick={() => setConfirmation(null)}>Cancel</button>
            </div>}
          </div>;
        })}
      </div>
    </section>
  );
}
