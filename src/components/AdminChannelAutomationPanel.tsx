"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import {
  ArrowsClockwise,
  Broadcast,
  CalendarBlank,
  Check,
  Code,
  Copy,
  File as FileIcon,
  Image as ImageIcon,
  Lightning,
  LinkSimple,
  PaperPlaneTilt,
  PencilSimple,
  Plus,
  Sparkle,
  TextB,
  TextItalic,
  Trash,
  UploadSimple,
  VideoCamera,
  X,
} from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { formatPriceUsdt } from "@/lib/format";
import {
  BULK_IMPORT_LIMIT,
  type ChannelAutomationStats,
  type ChannelDTO,
  type ChannelPostButton,
  type ChannelPostDTO,
  type ChannelPostMediaType,
  type ChannelPostStatus,
  type ChannelProductOption,
  COMMON_TIMEZONES,
} from "@/lib/telegram/channel-types";

interface ChannelsApiResponse {
  configured: boolean;
  botHandle: string;
  appUrl: string;
  channels: ChannelDTO[];
  posts: ChannelPostDTO[];
  pagination: {
    total: number;
    page: number;
    pageSize: number;
  };
  stats: ChannelAutomationStats;
  products: ChannelProductOption[];
}

interface UploadedMediaState {
  mediaType: Exclude<ChannelPostMediaType, "none">;
  mediaFilePath: string;
  mediaFileName: string;
  mediaMimeType: string;
  mediaSizeBytes: number;
  previewUrl: string;
}

const SAMPLE_BULK_CSV = `content,media_url,product_slug,button_text,button_url,scheduled_at
"<b>Daily Pick: {{title}}</b>\n\nInstant USDT settlement for <b>{{price}}</b>.\nStock: <b>{{stock}}</b>\n\nTap below to order inside @grenshopify_bot.",,,,"",
"<b>How to pay on GrenShop in 60s</b>\n\n1. Open our bot\n2. Pick USDT BEP20 or USDC BEP20\n3. Scan & receive automatically\n\nQuestions? Message {{support}}.",,,"Open Store",https://t.me/grenshopify_bot,`;

const SAMPLE_BULK_JSON = JSON.stringify(
  [
    {
      content:
        "<b>Featured Deal: {{title}}</b>\n\nPrice: <b>{{price}}</b> · Stock: <b>{{stock}}</b>\nInstant delivery via @grenshopify_bot.",
      productSlug: "",
      pinMessage: false,
    },
    {
      content:
        "<b>Why use GrenShop Wallet?</b>\n\nTop up once in USDT/USDC BEP20 and check out in 1 tap with automatic refunds.",
      buttonText: "Open @grenshopify_bot",
      buttonUrl: "https://t.me/grenshopify_bot?start=shop",
    },
  ],
  null,
  2
);

function toLocalDateTimeInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatFileBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderTelegramPreviewHtml(rawHtml: string): string {
  return rawHtml
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/&lt;(b|strong)&gt;([\s\S]*?)&lt;\/\1&gt;/gi, "<strong>$2</strong>")
    .replace(/&lt;(i|em)&gt;([\s\S]*?)&lt;\/\1&gt;/gi, "<em>$2</em>")
    .replace(/&lt;(u)&gt;([\s\S]*?)&lt;\/\1&gt;/gi, "<u>$2</u>")
    .replace(
      /&lt;code&gt;([\s\S]*?)&lt;\/code&gt;/gi,
      '<code class="px-1 py-0.5 rounded bg-[var(--surface-subtle)] font-mono-code text-[11px]">$1</code>'
    )
    .replace(/\n/g, "<br />");
}

function MediaKindBadge({
  mediaType,
  previewUrl,
  fileName,
}: {
  mediaType: ChannelPostMediaType;
  previewUrl: string | null;
  fileName?: string | null;
}) {
  if (mediaType === "none" && !previewUrl) return null;
  if (mediaType === "photo" && previewUrl) {
    return (
      <div className="mt-1.5 inline-flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg)] p-1 pr-2">
        <img
          src={previewUrl}
          alt={fileName || "Attached image"}
          className="h-7 w-7 rounded object-cover"
        />
        <span className="text-[11px] font-medium text-[var(--ink-muted)] truncate max-w-[140px]">
          {fileName || "Photo"}
        </span>
      </div>
    );
  }
  return (
    <span className="mt-1.5 inline-flex items-center gap-1 rounded px-2 py-0.5 border border-[var(--border)] bg-[var(--surface-subtle)] text-[11px] font-medium text-[var(--ink)]">
      {mediaType === "video" ? (
        <VideoCamera size={12} weight="duotone" aria-hidden="true" />
      ) : mediaType === "photo" ? (
        <ImageIcon size={12} weight="duotone" aria-hidden="true" />
      ) : (
        <FileIcon size={12} weight="duotone" aria-hidden="true" />
      )}
      <span className="truncate max-w-[140px]">
        {fileName || mediaType.toUpperCase()}
      </span>
    </span>
  );
}

export function AdminChannelAutomationPanel() {
  const t = useTranslations("admin");
  const contentTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<ChannelsApiResponse | null>(null);
  const [copiedCron, setCopiedCron] = useState(false);

  // Filters & pagination for posts queue
  const [filterChannelId, setFilterChannelId] = useState("all");
  const [filterStatus, setFilterStatus] = useState<ChannelPostStatus | "all">(
    "all"
  );
  const [filterSearch, setFilterSearch] = useState("");
  const [page, setPage] = useState(1);

  // Channel create/edit form
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [showChannelForm, setShowChannelForm] = useState(false);
  const [chName, setChName] = useState("");
  const [chChatId, setChChatId] = useState("");
  const [chLocale, setChLocale] = useState<"en" | "pt-BR">("en");
  const [chTimezone, setChTimezone] = useState("UTC");
  const [chEnabled, setChEnabled] = useState(true);
  const [chSlots, setChSlots] = useState("09:00, 14:00, 20:00");
  const [chAutoSpotlight, setChAutoSpotlight] = useState(true);
  const [chSpotlightHours, setChSpotlightHours] = useState("12");
  const [chSpotlightCooldownDays, setChSpotlightCooldownDays] = useState("7");
  const [chSpotlightFeaturedOnly, setChSpotlightFeaturedOnly] = useState(false);
  const [chFooterHtml, setChFooterHtml] = useState("");

  // Single composer state
  const [composerMode, setComposerMode] = useState<"single" | "bulk">("single");
  const [postChannelId, setPostChannelId] = useState("");
  const [postProductId, setPostProductId] = useState("");
  const [postContent, setPostContent] = useState("");
  const [mediaSourceMode, setMediaSourceMode] = useState<
    "none" | "upload" | "url"
  >("none");
  const [requestedMediaKind, setRequestedMediaKind] = useState<
    "auto" | "photo" | "video" | "document"
  >("auto");
  const [uploadedMedia, setUploadedMedia] =
    useState<UploadedMediaState | null>(null);
  const [postMediaUrl, setPostMediaUrl] = useState("");
  const [postButtons, setPostButtons] = useState<ChannelPostButton[]>([]);
  const [postAutoBuy, setPostAutoBuy] = useState(true);
  const [postSkipOos, setPostSkipOos] = useState(true);
  const [postPin, setPostPin] = useState(false);
  const [postSilent, setPostSilent] = useState(false);
  const [postSchedMode, setPostSchedMode] = useState<
    "next_slot" | "exact" | "draft"
  >("next_slot");
  const [postSchedAt, setPostSchedAt] = useState(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 3600_000))
  );

  // Bulk importer state
  const [bulkChannelId, setBulkChannelId] = useState("");
  const [bulkFormat, setBulkFormat] = useState<
    "auto" | "csv" | "json" | "lines"
  >("auto");
  const [bulkRawText, setBulkRawText] = useState("");
  const [bulkStrategy, setBulkStrategy] = useState<
    "channel_slots" | "interval_minutes"
  >("channel_slots");
  const [bulkIntervalMins, setBulkIntervalMins] = useState("240");
  const [bulkStartAt, setBulkStartAt] = useState(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 600_000))
  );
  const [bulkShuffle, setBulkShuffle] = useState(false);
  const [bulkDefaultProductId, setBulkDefaultProductId] = useState("");
  const [bulkSharedMedia, setBulkSharedMedia] =
    useState<UploadedMediaState | null>(null);
  const [bulkDefaultUrl, setBulkDefaultUrl] = useState("");
  const [bulkAutoBuy, setBulkAutoBuy] = useState(true);
  const [bulkSkipOos, setBulkSkipOos] = useState(true);

  // Post inline editor state
  const [editingPost, setEditingPost] = useState<ChannelPostDTO | null>(null);
  const [editPostContent, setEditPostContent] = useState("");
  const [editPostSchedAt, setEditPostSchedAt] = useState("");
  const [editPostStatus, setEditPostStatus] =
    useState<ChannelPostStatus>("scheduled");
  const [editPostImageUrl, setEditPostImageUrl] = useState("");
  const [editPostMediaType, setEditPostMediaType] =
    useState<ChannelPostMediaType>("none");
  const [editUploadedMedia, setEditUploadedMedia] =
    useState<UploadedMediaState | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        channelId: filterChannelId,
        status: filterStatus,
        search: filterSearch,
        page: String(page),
        pageSize: "25",
      });
      const res = await fetch(`/api/admin/telegram/channels?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        setErrorMsg("Failed to load channel automation data");
        return;
      }
      const json = (await res.json()) as ChannelsApiResponse;
      setData(json);
      if (json.channels.length > 0) {
        setPostChannelId((prev) =>
          json.channels.some((c) => c.id === prev) ? prev : json.channels[0].id
        );
        setBulkChannelId((prev) =>
          json.channels.some((c) => c.id === prev) ? prev : json.channels[0].id
        );
      }
    } catch {
      setErrorMsg("Failed to load channel automation data");
    } finally {
      setLoading(false);
    }
  }, [filterChannelId, filterStatus, filterSearch, page]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const callAction = async (
    payload: Record<string, unknown>,
    successText: string | ((json: Record<string, unknown>) => string)
  ) => {
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/telegram/channels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!res.ok) {
        setErrorMsg(
          typeof json.error === "string"
            ? json.error
            : "Channel action failed"
        );
        return null;
      }
      setFeedback(
        typeof successText === "function" ? successText(json) : successText
      );
      await loadAll();
      return json;
    } finally {
      setBusy(false);
    }
  };

  const uploadMediaFile = async (
    file: File,
    target: "single" | "bulk" | "edit",
    mediaKind: "auto" | "photo" | "video" | "document" = "auto"
  ) => {
    setUploadingMedia(true);
    setErrorMsg(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("mediaType", mediaKind);
      const res = await fetch("/api/admin/telegram/channels/upload", {
        method: "POST",
        body: form,
      });
      const json = (await res.json()) as {
        error?: string;
        mediaType?: Exclude<ChannelPostMediaType, "none">;
        mediaFilePath?: string;
        mediaFileName?: string;
        mediaMimeType?: string;
        mediaSizeBytes?: number;
        previewUrl?: string;
      };
      if (!res.ok || !json.mediaFilePath || !json.previewUrl || !json.mediaType) {
        setErrorMsg(json.error || "Failed to upload attachment");
        return;
      }

      const nextState: UploadedMediaState = {
        mediaType: json.mediaType,
        mediaFilePath: json.mediaFilePath,
        mediaFileName: json.mediaFileName || file.name,
        mediaMimeType: json.mediaMimeType || file.type || "application/octet-stream",
        mediaSizeBytes: json.mediaSizeBytes || file.size,
        previewUrl: json.previewUrl,
      };
      if (target === "single") {
        setUploadedMedia(nextState);
        setMediaSourceMode("upload");
        setPostMediaUrl("");
      } else if (target === "bulk") {
        setBulkSharedMedia(nextState);
        setBulkDefaultUrl("");
      } else {
        setEditUploadedMedia(nextState);
        setEditPostMediaType(nextState.mediaType);
        setEditPostImageUrl("");
      }
    } catch {
      setErrorMsg("Failed to upload attachment");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleComposerDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await uploadMediaFile(file, "single", requestedMediaKind);
    }
  };

  const insertAroundSelection = (before: string, after = "") => {
    const el = contentTextareaRef.current;
    if (!el) {
      setPostContent((prev) => `${prev}${before}${after}`);
      return;
    }
    const start = el.selectionStart ?? postContent.length;
    const end = el.selectionEnd ?? postContent.length;
    const selected = postContent.slice(start, end);
    const next =
      postContent.slice(0, start) +
      before +
      selected +
      after +
      postContent.slice(end);
    setPostContent(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + before.length + selected.length + after.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const resetChannelForm = () => {
    setEditingChannelId(null);
    setShowChannelForm(false);
    setChName("");
    setChChatId("");
    setChLocale("en");
    setChTimezone("UTC");
    setChEnabled(true);
    setChSlots("09:00, 14:00, 20:00");
    setChAutoSpotlight(true);
    setChSpotlightHours("12");
    setChSpotlightCooldownDays("7");
    setChSpotlightFeaturedOnly(false);
    setChFooterHtml("");
  };

  const openEditChannel = (ch: ChannelDTO) => {
    setEditingChannelId(ch.id);
    setShowChannelForm(true);
    setChName(ch.name);
    setChChatId(ch.chatId);
    setChLocale(ch.locale);
    setChTimezone(ch.timezone);
    setChEnabled(ch.enabled);
    setChSlots(ch.slotTimes.join(", "));
    setChAutoSpotlight(ch.autoSpotlightEnabled);
    setChSpotlightHours(String(ch.spotlightIntervalHours));
    setChSpotlightCooldownDays(String(ch.spotlightCooldownDays));
    setChSpotlightFeaturedOnly(ch.spotlightFeaturedOnly);
    setChFooterHtml(ch.defaultFooterHtml ?? "");
  };

  const handleSaveChannel = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      action: editingChannelId ? "update_channel" : "create_channel",
      ...(editingChannelId ? { id: editingChannelId } : {}),
      name: chName.trim(),
      chatId: chChatId.trim(),
      locale: chLocale,
      timezone: chTimezone.trim() || "UTC",
      enabled: chEnabled,
      slotTimes: chSlots,
      autoSpotlightEnabled: chAutoSpotlight,
      spotlightIntervalHours: Math.max(
        1,
        Math.min(168, Number(chSpotlightHours) || 12)
      ),
      spotlightCooldownDays: Math.max(
        1,
        Math.min(90, Number(chSpotlightCooldownDays) || 7)
      ),
      spotlightFeaturedOnly: chSpotlightFeaturedOnly,
      defaultFooterHtml: chFooterHtml.trim() || null,
    };

    const ok = await callAction(
      payload,
      editingChannelId ? t("chChannelUpdated") : t("chChannelCreated")
    );
    if (ok) resetChannelForm();
  };

  const handleCreatePost = async (e: FormEvent) => {
    e.preventDefault();
    if (!postChannelId) {
      setErrorMsg(t("chSelectChannelFirst"));
      return;
    }

    const buttons = postButtons
      .map((b) => ({ text: b.text.trim(), url: b.url.trim() }))
      .filter((b) => b.text && b.url);

    const scheduledIso =
      postSchedMode === "exact" && postSchedAt
        ? new Date(postSchedAt).toISOString()
        : null;

    const effectiveMediaType: ChannelPostMediaType =
      mediaSourceMode === "upload" && uploadedMedia
        ? uploadedMedia.mediaType
        : mediaSourceMode === "url" && postMediaUrl.trim()
          ? requestedMediaKind === "auto"
            ? "photo"
            : requestedMediaKind
          : "none";

    const ok = await callAction(
      {
        action: "create_post",
        channelId: postChannelId,
        productId: postProductId || null,
        contentHtml: postContent,
        imageUrl:
          mediaSourceMode === "url" ? postMediaUrl.trim() || null : null,
        mediaType: effectiveMediaType,
        mediaFilePath:
          mediaSourceMode === "upload" && uploadedMedia
            ? uploadedMedia.mediaFilePath
            : null,
        mediaFileName:
          mediaSourceMode === "upload" && uploadedMedia
            ? uploadedMedia.mediaFileName
            : null,
        mediaMimeType:
          mediaSourceMode === "upload" && uploadedMedia
            ? uploadedMedia.mediaMimeType
            : null,
        mediaSizeBytes:
          mediaSourceMode === "upload" && uploadedMedia
            ? uploadedMedia.mediaSizeBytes
            : null,
        buttons,
        autoBuyButton: postAutoBuy,
        skipIfOutOfStock: postSkipOos,
        pinMessage: postPin,
        disableNotification: postSilent,
        scheduleMode: postSchedMode,
        scheduledAt: scheduledIso,
      },
      t("chPostCreated")
    );
    if (ok) {
      setPostContent("");
      setMediaSourceMode("none");
      setUploadedMedia(null);
      setPostMediaUrl("");
      setPostButtons([]);
    }
  };

  const handleBulkFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setBulkRawText(content);
    if (file.name.toLowerCase().endsWith(".json")) {
      setBulkFormat("json");
    } else if (file.name.toLowerCase().endsWith(".csv")) {
      setBulkFormat("csv");
    } else {
      setBulkFormat("auto");
    }
  };

  const handleBulkImport = async (e: FormEvent) => {
    e.preventDefault();
    if (!bulkChannelId) {
      setErrorMsg(t("chSelectChannelFirst"));
      return;
    }
    const ok = await callAction(
      {
        action: "bulk_import",
        channelId: bulkChannelId,
        format: bulkFormat,
        rawText: bulkRawText,
        scheduleStrategy: bulkStrategy,
        intervalMinutes: Math.max(1, Number(bulkIntervalMins) || 240),
        startAt: bulkStartAt ? new Date(bulkStartAt).toISOString() : null,
        shuffle: bulkShuffle,
        defaultProductId: bulkDefaultProductId || null,
        mediaType: bulkSharedMedia
          ? bulkSharedMedia.mediaType
          : bulkDefaultUrl.trim()
            ? "photo"
            : "none",
        mediaFilePath: bulkSharedMedia?.mediaFilePath ?? null,
        mediaFileName: bulkSharedMedia?.mediaFileName ?? null,
        mediaMimeType: bulkSharedMedia?.mediaMimeType ?? null,
        mediaSizeBytes: bulkSharedMedia?.mediaSizeBytes ?? null,
        defaultImageUrl: !bulkSharedMedia
          ? bulkDefaultUrl.trim() || null
          : null,
        autoBuyButton: bulkAutoBuy,
        skipIfOutOfStock: bulkSkipOos,
      },
      (json) =>
        t("chBulkImported", {
          count: Number(json.importedCount ?? 0),
        })
    );
    if (ok) {
      setBulkRawText("");
      setBulkSharedMedia(null);
      setBulkDefaultUrl("");
    }
  };

  const handleSavePostEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPost) return;
    const ok = await callAction(
      {
        action: "update_post",
        id: editingPost.id,
        contentHtml: editPostContent,
        imageUrl: editUploadedMedia ? null : editPostImageUrl.trim() || null,
        mediaType: editUploadedMedia
          ? editUploadedMedia.mediaType
          : editPostImageUrl.trim()
            ? editPostMediaType === "none"
              ? "photo"
              : editPostMediaType
            : "none",
        mediaFilePath: editUploadedMedia?.mediaFilePath ?? null,
        mediaFileName: editUploadedMedia?.mediaFileName ?? null,
        mediaMimeType: editUploadedMedia?.mediaMimeType ?? null,
        mediaSizeBytes: editUploadedMedia?.mediaSizeBytes ?? null,
        status: editPostStatus,
        scheduledAt: editPostSchedAt
          ? new Date(editPostSchedAt).toISOString()
          : undefined,
      },
      t("chPostUpdated")
    );
    if (ok) {
      setEditingPost(null);
      setEditUploadedMedia(null);
    }
  };

  const totalPages = useMemo(() => {
    if (!data) return 1;
    return Math.max(
      1,
      Math.ceil(data.pagination.total / data.pagination.pageSize)
    );
  }, [data]);

  const cronEndpointUrl = useMemo(() => {
    const base = data?.appUrl || "https://your-domain.com";
    return `${base}/api/cron/telegram-scheduler`;
  }, [data?.appUrl]);

  const selectedChannel = useMemo(
    () => data?.channels.find((c) => c.id === postChannelId) ?? null,
    [data?.channels, postChannelId]
  );

  const selectedProduct = useMemo(
    () => data?.products.find((p) => p.id === postProductId) ?? null,
    [data?.products, postProductId]
  );

  const hasSingleMedia =
    (mediaSourceMode === "upload" && Boolean(uploadedMedia)) ||
    (mediaSourceMode === "url" && Boolean(postMediaUrl.trim()));

  const previewText = useMemo(() => {
    const botHandle = data?.botHandle || "grenshopify_bot";
    const appUrl = data?.appUrl || "https://grenshop.com";
    const base =
      postContent.trim() ||
      t("chPreviewPlaceholder");
    let substituted = base
      .replaceAll("{{title}}", selectedProduct?.titleEn || "Product Title")
      .replaceAll(
        "{{price}}",
        selectedProduct ? formatPriceUsdt(selectedProduct.priceCents) : "19.99 USDT"
      )
      .replaceAll(
        "{{stock}}",
        selectedProduct
          ? selectedProduct.availableStock === null
            ? "Available"
            : String(selectedProduct.availableStock)
          : "24"
      )
      .replaceAll(
        "{{bot_url}}",
        selectedProduct
          ? `https://t.me/${botHandle}?start=p_${selectedProduct.id}`
          : `https://t.me/${botHandle}?start=shop`
      )
      .replaceAll(
        "{{shop_url}}",
        selectedProduct ? `${appUrl}/en/products/${selectedProduct.slug}` : `${appUrl}/en`
      )
      .replaceAll("{{support}}", "@GrenShopSupport");

    const footer = selectedChannel?.defaultFooterHtml?.trim();
    if (footer && postContent.trim() && !substituted.includes(footer)) {
      substituted = `${substituted}\n\n${footer}`;
    }
    return substituted;
  }, [data?.appUrl, data?.botHandle, postContent, selectedChannel, selectedProduct, t]);

  const previewLimit = hasSingleMedia ? 1024 : 4096;
  const previewLength = previewText.length;

  if (loading && !data) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-muted)]">
        {t("chLoading")}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {(feedback || errorMsg) && (
        <div
          role={errorMsg ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm font-semibold ${
            errorMsg
              ? "border-[var(--danger)]/40 bg-[var(--danger-bg)] text-[var(--danger)]"
              : "border-[#2DD4BF] bg-[var(--mint-bg)] text-[var(--mint-ink)]"
          }`}
        >
          {errorMsg ?? feedback}
        </div>
      )}

      {/* Card 1: Overview Stats & Scheduler Runner */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[var(--ink)] flex items-center gap-2">
              <Broadcast
                size={20}
                weight="duotone"
                className="text-[var(--violet-brand)]"
                aria-hidden="true"
              />
              <span>{t("chTitle")}</span>
            </h2>
            <p className="text-xs text-[var(--ink-muted)] max-w-2xl">
              {t("chSubtitle", {
                bot: `@${data?.botHandle ?? "grenshopify_bot"}`,
              })}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy || !data?.configured}
              onClick={() =>
                callAction({ action: "run_scheduler_now" }, (json) =>
                  t("chSchedulerRan", {
                    sent: Number(json.sent ?? 0),
                    spotlights: Number(json.spotlightsSent ?? 0),
                    skipped: Number(json.skippedOos ?? 0),
                  })
                )
              }
              className="min-h-10 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Lightning size={14} weight="bold" aria-hidden="true" />
              <span>{t("chRunDueNow")}</span>
            </button>
            <button
              type="button"
              disabled={busy || loading}
              onClick={() => void loadAll()}
              className="min-h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--violet-brand)] text-xs font-semibold text-[var(--ink)] disabled:opacity-50 cursor-pointer"
            >
              <ArrowsClockwise size={14} weight="bold" aria-hidden="true" />
              <span>{t("chRefresh")}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">
              {t("chStatChannels")}
            </div>
            <div className="mt-0.5 text-2xl font-bold font-mono-code tabular-nums text-[var(--ink)]">
              {data?.stats.enabledChannels ?? 0}/{data?.stats.totalChannels ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">
              {t("chStatScheduled")}
            </div>
            <div className="mt-0.5 text-2xl font-bold font-mono-code tabular-nums text-[var(--violet-brand)]">
              {(data?.stats.scheduledPosts ?? 0).toLocaleString()}
              {(data?.stats.dueNowPosts ?? 0) > 0 && (
                <span className="ml-2 text-xs font-semibold text-[var(--mint-ink)]">
                  ({data?.stats.dueNowPosts} due)
                </span>
              )}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">
              {t("chStatSent")}
            </div>
            <div className="mt-0.5 text-2xl font-bold font-mono-code tabular-nums text-[var(--mint-ink)]">
              {(data?.stats.sentPosts ?? 0).toLocaleString()}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">
              {t("chStatSkippedFailed")}
            </div>
            <div className="mt-0.5 text-2xl font-bold font-mono-code tabular-nums text-[var(--ink)]">
              {data?.stats.skippedOosPosts ?? 0} / {data?.stats.failedPosts ?? 0}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-[var(--ink-muted)]">
            <span className="font-semibold text-[var(--ink)]">
              {t("chCronHintLabel")}:
            </span>{" "}
            <code className="font-mono-code text-[11px]">{cronEndpointUrl}</code>{" "}
            (1 min cron in prod; auto-ticks every 30s in{" "}
            <code className="font-mono-code">pnpm dev</code>)
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(cronEndpointUrl);
              setCopiedCron(true);
              setTimeout(() => setCopiedCron(false), 2000);
            }}
            className="min-h-8 px-2.5 inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--violet-brand)] text-[11px] font-semibold text-[var(--ink)] cursor-pointer"
          >
            {copiedCron ? (
              <Check size={12} weight="bold" aria-hidden="true" />
            ) : (
              <Copy size={12} aria-hidden="true" />
            )}
            <span>{copiedCron ? "Copied" : "Copy URL"}</span>
          </button>
        </div>
      </section>

      {/* Card 2: Connected Channels */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)]">
              {t("chChannelsTitle")}
            </h3>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {t("chChannelsSubtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (showChannelForm && !editingChannelId) {
                resetChannelForm();
              } else {
                resetChannelForm();
                setShowChannelForm(true);
              }
            }}
            className="min-h-10 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--midnight)] dark:bg-[var(--violet-cta)] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus size={14} weight="bold" aria-hidden="true" />
            <span>{t("chAddChannelBtn")}</span>
          </button>
        </div>

        {showChannelForm && (
          <form
            onSubmit={handleSaveChannel}
            className="rounded-xl border border-[var(--violet-brand)]/40 bg-[var(--bg)] p-5 space-y-4"
          >
            <div className="text-sm font-bold text-[var(--ink)]">
              {editingChannelId ? t("chEditChannelTitle") : t("chAddChannelBtn")}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  {t("chNameLabel")}
                </label>
                <input
                  type="text"
                  required
                  value={chName}
                  onChange={(e) => setChName(e.target.value)}
                  placeholder="GrenShop Deals"
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  {t("chChatIdLabel")}
                </label>
                <input
                  type="text"
                  required
                  value={chChatId}
                  onChange={(e) => setChChatId(e.target.value)}
                  placeholder="@your_channel or -100..."
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm font-mono-code text-[var(--ink)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  {t("chLocaleLabel")}
                </label>
                <select
                  value={chLocale}
                  onChange={(e) =>
                    setChLocale(e.target.value === "pt-BR" ? "pt-BR" : "en")
                  }
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                >
                  <option value="en">English (en)</option>
                  <option value="pt-BR">Portugues (pt-BR)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  {t("chTimezoneLabel")}
                </label>
                <select
                  value={chTimezone}
                  onChange={(e) => setChTimezone(e.target.value)}
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                >
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  {t("chSlotTimesLabel")}
                </label>
                <input
                  type="text"
                  value={chSlots}
                  onChange={(e) => setChSlots(e.target.value)}
                  placeholder="09:00, 14:00, 20:00"
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm font-mono-code text-[var(--ink)]"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 font-semibold text-[var(--ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chEnabled}
                    onChange={(e) => setChEnabled(e.target.checked)}
                    className="size-4 accent-[var(--violet-cta)]"
                  />
                  <span>{t("chEnabledLabel")}</span>
                </label>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-3 text-xs">
              <label className="inline-flex items-center gap-2 font-semibold text-[var(--ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={chAutoSpotlight}
                  onChange={(e) => setChAutoSpotlight(e.target.checked)}
                  className="size-4 accent-[var(--violet-cta)]"
                />
                <Sparkle
                  size={15}
                  weight="duotone"
                  className="text-[var(--violet-brand)]"
                  aria-hidden="true"
                />
                <span>{t("chAutoSpotlightLabel")}</span>
              </label>

              {chAutoSpotlight && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[var(--ink-muted)] mb-1">
                      {t("chSpotlightIntervalLabel")}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={168}
                      value={chSpotlightHours}
                      onChange={(e) => setChSpotlightHours(e.target.value)}
                      className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono-code text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--ink-muted)] mb-1">
                      {t("chSpotlightCooldownLabel")}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={chSpotlightCooldownDays}
                      onChange={(e) =>
                        setChSpotlightCooldownDays(e.target.value)
                      }
                      className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono-code text-[var(--ink)]"
                    />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="inline-flex items-center gap-2 text-[var(--ink)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={chSpotlightFeaturedOnly}
                        onChange={(e) =>
                          setChSpotlightFeaturedOnly(e.target.checked)
                        }
                        className="size-4 accent-[var(--violet-cta)]"
                      />
                      <span>{t("chSpotlightFeaturedLabel")}</span>
                    </label>
                  </div>
                </div>
              )}
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-[var(--ink)] mb-1">
                {t("chDefaultFooterLabel")}
              </label>
              <textarea
                rows={2}
                value={chFooterHtml}
                onChange={(e) => setChFooterHtml(e.target.value)}
                placeholder="Bot: @grenshopify_bot · Support: @GrenShopSupport"
                className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-mono-code text-[var(--ink)]"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy}
                className="min-h-11 px-5 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {editingChannelId ? t("chSaveChannelBtn") : t("chAddChannelBtn")}
              </button>
              <button
                type="button"
                onClick={resetChannelForm}
                className="min-h-11 px-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--violet-brand)] text-xs font-semibold text-[var(--ink)] cursor-pointer"
              >
                {t("pmCancelAction")}
              </button>
            </div>
          </form>
        )}

        {!data?.channels.length ? (
          <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg)] p-5 text-xs text-[var(--ink-muted)]">
            {t("chNoChannelsEmpty")}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {data.channels.map((ch) => (
              <div
                key={ch.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[var(--ink)]">
                        {ch.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          ch.enabled
                            ? "bg-[var(--mint-bg)] text-[var(--mint-ink)]"
                            : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                        }`}
                      >
                        {ch.enabled ? t("pmStatusActive") : t("pmStatusDisabled")}
                      </span>
                    </div>
                    <div className="text-xs font-mono-code text-[var(--ink-muted)] mt-0.5">
                      {ch.chatId} · {ch.locale} · {ch.timezone}
                    </div>
                  </div>
                  <div className="text-right text-[11px] text-[var(--ink-muted)] tabular-nums">
                    <div>
                      <strong className="text-[var(--violet-brand)]">
                        {ch.scheduledCount}
                      </strong>{" "}
                      queued ·{" "}
                      <strong className="text-[var(--mint-ink)]">
                        {ch.sentCount}
                      </strong>{" "}
                      sent
                    </div>
                    <div>
                      Slots:{" "}
                      <span className="font-mono-code">
                        {ch.slotTimes.join(", ")}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-[var(--ink-muted)] flex flex-wrap gap-x-4 gap-y-1">
                  <span>
                    Auto-Spotlight:{" "}
                    <strong className="text-[var(--ink)]">
                      {ch.autoSpotlightEnabled
                        ? `Every ${ch.spotlightIntervalHours}h (${ch.spotlightCooldownDays}d cooldown)`
                        : "Off"}
                    </strong>
                  </span>
                  {ch.lastPostedAt && (
                    <span>
                      Last post: {new Date(ch.lastPostedAt).toLocaleString()}
                    </span>
                  )}
                </div>

                {ch.lastError && (
                  <div className="text-[11px] text-[var(--danger)] break-words">
                    {ch.lastError}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || !data.configured}
                    onClick={() =>
                      callAction(
                        { action: "test_channel", id: ch.id },
                        t("chTestPostSent", { channel: ch.name })
                      )
                    }
                    className="min-h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--violet-brand)] text-[11px] font-semibold text-[var(--ink)] disabled:opacity-50 cursor-pointer"
                  >
                    {t("chTestBtn")}
                  </button>
                  <button
                    type="button"
                    disabled={busy || !data.configured}
                    onClick={() =>
                      callAction(
                        { action: "post_spotlight_now", channelId: ch.id },
                        (json) =>
                          t("chSpotlightSent", {
                            product: String(json.productTitle ?? "Product"),
                          })
                      )
                    }
                    className="min-h-9 px-3 inline-flex items-center gap-1 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] text-[11px] font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    <Sparkle size={12} weight="fill" aria-hidden="true" />
                    <span>{t("chSpotlightNowBtn")}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openEditChannel(ch)}
                    className="min-h-9 px-3 inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--violet-brand)] text-[11px] font-semibold text-[var(--ink)] cursor-pointer"
                  >
                    <PencilSimple size={12} aria-hidden="true" />
                    <span>{t("pmEditAction")}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      callAction(
                        {
                          action: "update_channel",
                          id: ch.id,
                          enabled: !ch.enabled,
                        },
                        t("chChannelUpdated")
                      )
                    }
                    className="min-h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--violet-brand)] text-[11px] font-semibold text-[var(--ink)] cursor-pointer"
                  >
                    {ch.enabled ? t("pmDisableAction") : t("pmEnableAction")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        !window.confirm(
                          t("chDeleteConfirm", { name: ch.name })
                        )
                      ) {
                        return;
                      }
                      void callAction(
                        { action: "delete_channel", id: ch.id },
                        t("chChannelDeleted")
                      );
                    }}
                    className="min-h-9 px-3 inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--danger)] text-[11px] font-semibold text-[var(--danger)] cursor-pointer"
                  >
                    <Trash size={12} aria-hidden="true" />
                    <span>{t("pmRemoveAction")}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Card 3: Composer (Split Live Preview) & Bulk Importer */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)]">
              {t("chComposerTitle")}
            </h3>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {t("chComposerSubtitle", {
                limit: BULK_IMPORT_LIMIT.toLocaleString(),
              })}
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-1 gap-1">
            <button
              type="button"
              onClick={() => setComposerMode("single")}
              className={`min-h-9 px-3.5 rounded-md text-xs font-semibold cursor-pointer ${
                composerMode === "single"
                  ? "bg-[var(--surface)] text-[var(--ink)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              {t("chSingleTab")}
            </button>
            <button
              type="button"
              onClick={() => setComposerMode("bulk")}
              className={`min-h-9 px-3.5 inline-flex items-center gap-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                composerMode === "bulk"
                  ? "bg-[var(--surface)] text-[var(--ink)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              <UploadSimple size={14} weight="bold" aria-hidden="true" />
              <span>{t("chBulkTab")}</span>
            </button>
          </div>
        </div>

        {composerMode === "single" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Form: 7 cols */}
            <form
              onSubmit={handleCreatePost}
              className="lg:col-span-7 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-[var(--ink)] mb-1">
                    {t("chTargetChannelLabel")}
                  </label>
                  <select
                    required
                    value={postChannelId}
                    onChange={(e) => setPostChannelId(e.target.value)}
                    className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                  >
                    <option value="">-- Select channel --</option>
                    {data?.channels.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.name} ({ch.chatId})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[var(--ink)] mb-1">
                    {t("chLinkedProductLabel")}
                  </label>
                  <select
                    value={postProductId}
                    onChange={(e) => setPostProductId(e.target.value)}
                    className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                  >
                    <option value="">{t("chNoLinkedProduct")}</option>
                    {data?.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.titleEn} — {formatPriceUsdt(p.priceCents)} (
                        {p.availableStock === null
                          ? "on-demand"
                          : `${p.availableStock} left`}
                        )
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Content + Toolbar */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <label
                    htmlFor="ch-single-content"
                    className="font-semibold text-[var(--ink)]"
                  >
                    {t("chContentHtmlLabel")}
                  </label>
                  <span
                    className={`font-mono-code text-[11px] tabular-nums ${
                      previewLength > previewLimit
                        ? "text-[var(--danger)] font-bold"
                        : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {previewLength} / {previewLimit}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-1.5">
                  <button
                    type="button"
                    onClick={() => insertAroundSelection("<b>", "</b>")}
                    title="Bold"
                    aria-label="Insert bold tags"
                    className="min-h-8 px-2 inline-flex items-center gap-1 rounded bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--violet-brand)] text-xs font-semibold text-[var(--ink)] cursor-pointer"
                  >
                    <TextB size={13} weight="bold" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertAroundSelection("<i>", "</i>")}
                    title="Italic"
                    aria-label="Insert italic tags"
                    className="min-h-8 px-2 inline-flex items-center gap-1 rounded bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--violet-brand)] text-xs font-semibold text-[var(--ink)] cursor-pointer"
                  >
                    <TextItalic size={13} weight="bold" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertAroundSelection("<code>", "</code>")}
                    title="Monospace code"
                    aria-label="Insert code tags"
                    className="min-h-8 px-2 inline-flex items-center gap-1 rounded bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--violet-brand)] text-xs font-semibold text-[var(--ink)] cursor-pointer"
                  >
                    <Code size={13} weight="bold" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertAroundSelection('<a href="https://">', "</a>")
                    }
                    title="Hyperlink"
                    aria-label="Insert hyperlink tag"
                    className="min-h-8 px-2 inline-flex items-center gap-1 rounded bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--violet-brand)] text-xs font-semibold text-[var(--ink)] cursor-pointer"
                  >
                    <LinkSimple size={13} weight="bold" aria-hidden="true" />
                  </button>
                  <span className="mx-1 h-4 w-px bg-[var(--border)]" />
                  {[
                    "{{title}}",
                    "{{price}}",
                    "{{stock}}",
                    "{{bot_url}}",
                    "{{support}}",
                  ].map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => insertAroundSelection(token)}
                      className="min-h-8 px-2 rounded bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--violet-brand)] font-mono-code text-[11px] text-[var(--ink)] cursor-pointer"
                    >
                      {token}
                    </button>
                  ))}
                </div>

                <textarea
                  id="ch-single-content"
                  ref={contentTextareaRef}
                  rows={5}
                  required
                  value={postContent}
                  onChange={(e) => setPostContent(e.target.value)}
                  placeholder="<b>Deal of the Day: {{title}}</b>&#10;&#10;Live Price: <b>{{price}}</b>&#10;Stock: <b>{{stock}}</b>"
                  className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono-code text-[var(--ink)]"
                />
              </div>

              {/* Media Attachment Block (File Upload OR External URL) */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--ink)]">
                    {t("chMediaSectionLabel")}
                  </span>
                  <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5 gap-0.5">
                    {(["none", "upload", "url"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setMediaSourceMode(mode);
                          if (mode === "none") {
                            setUploadedMedia(null);
                            setPostMediaUrl("");
                          }
                        }}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                          mediaSourceMode === mode
                            ? "bg-[var(--violet-cta)] text-white"
                            : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                        }`}
                      >
                        {mode === "none"
                          ? t("chMediaNone")
                          : mode === "upload"
                            ? t("chMediaUpload")
                            : t("chMediaUrl")}
                      </button>
                    ))}
                  </div>
                </div>

                {mediaSourceMode !== "none" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[var(--ink-muted)]">
                      {t("chMediaKindLabel")}:
                    </span>
                    <select
                      value={requestedMediaKind}
                      onChange={(e) =>
                        setRequestedMediaKind(
                          e.target.value as
                            | "auto"
                            | "photo"
                            | "video"
                            | "document"
                        )
                      }
                      className="min-h-8 px-2.5 rounded-md border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--ink)]"
                    >
                      <option value="auto">{t("chMediaKindAuto")}</option>
                      <option value="photo">{t("chMediaKindPhoto")}</option>
                      <option value="video">{t("chMediaKindVideo")}</option>
                      <option value="document">
                        {t("chMediaKindDocument")}
                      </option>
                    </select>
                    <span className="text-[11px] text-[var(--ink-muted)]">
                      {t("chMediaCaptionHint")}
                    </span>
                  </div>
                )}

                {mediaSourceMode === "upload" && (
                  <div>
                    {uploadedMedia ? (
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          {uploadedMedia.mediaType === "photo" ? (
                            <img
                              src={uploadedMedia.previewUrl}
                              alt={uploadedMedia.mediaFileName}
                              className="h-12 w-12 rounded-md object-cover border border-[var(--border)] shrink-0"
                            />
                          ) : (
                            <div className="h-12 w-12 rounded-md bg-[var(--surface-subtle)] border border-[var(--border)] flex items-center justify-center shrink-0">
                              {uploadedMedia.mediaType === "video" ? (
                                <VideoCamera
                                  size={20}
                                  weight="duotone"
                                  aria-hidden="true"
                                />
                              ) : (
                                <FileIcon
                                  size={20}
                                  weight="duotone"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--ink)] truncate">
                              {uploadedMedia.mediaFileName}
                            </div>
                            <div className="text-[11px] text-[var(--ink-muted)] font-mono-code">
                              {uploadedMedia.mediaType.toUpperCase()} ·{" "}
                              {formatFileBytes(uploadedMedia.mediaSizeBytes)}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setUploadedMedia(null)}
                          className="min-h-8 px-2.5 inline-flex items-center gap-1 rounded-md border border-[var(--border)] hover:border-[var(--danger)] text-[11px] font-semibold text-[var(--danger)] cursor-pointer shrink-0"
                        >
                          <X size={12} weight="bold" aria-hidden="true" />
                          <span>{t("chRemoveMediaBtn")}</span>
                        </button>
                      </div>
                    ) : (
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragActive(true);
                        }}
                        onDragLeave={() => setDragActive(false)}
                        onDrop={(e) => void handleComposerDrop(e)}
                        className={`rounded-lg border-2 border-dashed px-4 py-5 text-center transition-colors ${
                          dragActive
                            ? "border-[var(--violet-brand)] bg-[var(--surface)]"
                            : "border-[var(--border)] bg-[var(--surface)]"
                        }`}
                      >
                        <label className="cursor-pointer block space-y-1.5">
                          <UploadSimple
                            size={22}
                            weight="duotone"
                            className="mx-auto text-[var(--violet-brand)]"
                            aria-hidden="true"
                          />
                          <div className="font-semibold text-[var(--ink)]">
                            {uploadingMedia
                              ? t("chUploadingMedia")
                              : t("chDropzoneLabel")}
                          </div>
                          <div className="text-[11px] text-[var(--ink-muted)]">
                            {t("chDropzoneFormats")}
                          </div>
                          <input
                            type="file"
                            disabled={uploadingMedia}
                            accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm,.pdf,.zip,.txt,.csv,.json,.docx,.xlsx,.md"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) {
                                void uploadMediaFile(
                                  f,
                                  "single",
                                  requestedMediaKind
                                );
                              }
                            }}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {mediaSourceMode === "url" && (
                  <div>
                    <input
                      type="url"
                      value={postMediaUrl}
                      onChange={(e) => setPostMediaUrl(e.target.value)}
                      placeholder="https://example.com/banner.png (or .mp4 / .pdf)"
                      className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                    />
                  </div>
                )}
              </div>

              {/* Dynamic Multi-Button Builder (up to 4 CTA buttons) */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--ink)]">
                    {t("chButtonsSectionLabel")}
                  </span>
                  {postButtons.length < 4 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPostButtons((prev) => [
                          ...prev,
                          { text: "", url: "https://t.me/grenshopify_bot" },
                        ])
                      }
                      className="min-h-8 px-2.5 inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--violet-brand)] text-[11px] font-semibold text-[var(--ink)] cursor-pointer"
                    >
                      <Plus size={12} weight="bold" aria-hidden="true" />
                      <span>{t("chAddCtaBtn")}</span>
                    </button>
                  )}
                </div>

                {postButtons.length === 0 ? (
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    {t("chNoCustomButtonsHint")}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {postButtons.map((btn, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                      >
                        <input
                          type="text"
                          value={btn.text}
                          maxLength={64}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPostButtons((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, text: val } : item
                              )
                            );
                          }}
                          placeholder={t("chBtnTextLabel")}
                          className="sm:col-span-5 min-h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--ink)]"
                        />
                        <input
                          type="url"
                          value={btn.url}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPostButtons((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, url: val } : item
                              )
                            );
                          }}
                          placeholder={t("chBtnUrlLabel")}
                          className="sm:col-span-6 min-h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-mono-code text-[var(--ink)]"
                        />
                        <button
                          type="button"
                          aria-label="Remove CTA button"
                          onClick={() =>
                            setPostButtons((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="sm:col-span-1 min-h-9 inline-flex items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--danger)] text-[var(--danger)] cursor-pointer"
                        >
                          <Trash size={13} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-[var(--ink)] mb-1">
                    {t("chScheduleModeLabel")}
                  </label>
                  <select
                    value={postSchedMode}
                    onChange={(e) =>
                      setPostSchedMode(
                        e.target.value as "next_slot" | "exact" | "draft"
                      )
                    }
                    className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                  >
                    <option value="next_slot">{t("chModeNextSlot")}</option>
                    <option value="exact">{t("chModeExactTime")}</option>
                    <option value="draft">{t("chModeDraft")}</option>
                  </select>
                </div>
                {postSchedMode === "exact" && (
                  <div>
                    <label className="block font-semibold text-[var(--ink)] mb-1">
                      {t("chExactDateTimeLabel")}
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={postSchedAt}
                      onChange={(e) => setPostSchedAt(e.target.value)}
                      className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-2 text-[var(--ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={postAutoBuy}
                    onChange={(e) => setPostAutoBuy(e.target.checked)}
                    className="size-4 accent-[var(--violet-cta)]"
                  />
                  <span>{t("chOptAutoBuy")}</span>
                </label>
                <label className="inline-flex items-center gap-2 text-[var(--ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={postSkipOos}
                    onChange={(e) => setPostSkipOos(e.target.checked)}
                    className="size-4 accent-[var(--violet-cta)]"
                  />
                  <span>{t("chOptSkipOos")}</span>
                </label>
                <label className="inline-flex items-center gap-2 text-[var(--ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={postPin}
                    onChange={(e) => setPostPin(e.target.checked)}
                    className="size-4 accent-[var(--violet-cta)]"
                  />
                  <span>{t("chOptPin")}</span>
                </label>
                <label className="inline-flex items-center gap-2 text-[var(--ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={postSilent}
                    onChange={(e) => setPostSilent(e.target.checked)}
                    className="size-4 accent-[var(--violet-cta)]"
                  />
                  <span>{t("chOptSilent")}</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={busy || uploadingMedia || !data?.channels.length}
                className="min-h-11 px-5 inline-flex items-center gap-2 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                <CalendarBlank size={16} weight="duotone" aria-hidden="true" />
                <span>{t("chSchedulePostBtn")}</span>
              </button>
            </form>

            {/* Right Sticky Preview: 5 cols */}
            <aside className="lg:col-span-5 lg:sticky lg:top-6 space-y-3">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
                  <div>
                    <div className="text-xs font-bold text-[var(--ink)]">
                      {t("chPreviewTitle")}
                    </div>
                    <div className="text-[11px] font-mono-code text-[var(--ink-muted)]">
                      {selectedChannel
                        ? `${selectedChannel.name} (${selectedChannel.chatId})`
                        : "@your_channel"}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[10px] font-mono-code text-[var(--ink-muted)]">
                    Telegram HTML
                  </span>
                </div>

                {/* Message bubble card */}
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                  {mediaSourceMode === "upload" && uploadedMedia && (
                    <div className="border-b border-[var(--border)] bg-[var(--surface-subtle)]">
                      {uploadedMedia.mediaType === "photo" ? (
                        <img
                          src={uploadedMedia.previewUrl}
                          alt="Post media preview"
                          className="w-full max-h-56 object-cover"
                        />
                      ) : (
                        <div className="p-3 flex items-center gap-2.5 text-xs">
                          {uploadedMedia.mediaType === "video" ? (
                            <VideoCamera
                              size={18}
                              weight="duotone"
                              className="text-[var(--violet-brand)] shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <FileIcon
                              size={18}
                              weight="duotone"
                              className="text-[var(--violet-brand)] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--ink)] truncate">
                              {uploadedMedia.mediaFileName}
                            </div>
                            <div className="text-[11px] font-mono-code text-[var(--ink-muted)]">
                              {uploadedMedia.mediaType.toUpperCase()} ·{" "}
                              {formatFileBytes(uploadedMedia.mediaSizeBytes)}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {mediaSourceMode === "url" && postMediaUrl.trim() && (
                    <div className="border-b border-[var(--border)] bg-[var(--surface-subtle)]">
                      {requestedMediaKind === "video" ||
                      /\.(mp4|mov|webm)(\?|$)/i.test(postMediaUrl) ? (
                        <div className="p-3 flex items-center gap-2 text-xs text-[var(--ink)]">
                          <VideoCamera
                            size={16}
                            weight="duotone"
                            className="text-[var(--violet-brand)] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate font-mono-code text-[11px]">
                            {postMediaUrl}
                          </span>
                        </div>
                      ) : requestedMediaKind === "document" ||
                        /\.(pdf|zip|txt|csv|json|docx|xlsx)(\?|$)/i.test(
                          postMediaUrl
                        ) ? (
                        <div className="p-3 flex items-center gap-2 text-xs text-[var(--ink)]">
                          <FileIcon
                            size={16}
                            weight="duotone"
                            className="text-[var(--violet-brand)] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate font-mono-code text-[11px]">
                            {postMediaUrl}
                          </span>
                        </div>
                      ) : (
                        <img
                          src={postMediaUrl}
                          alt="External URL preview"
                          className="w-full max-h-56 object-cover"
                        />
                      )}
                    </div>
                  )}

                  <div
                    className="p-3.5 text-xs leading-relaxed text-[var(--ink)] break-words"
                    dangerouslySetInnerHTML={{
                      __html: renderTelegramPreviewHtml(previewText),
                    }}
                  />
                </div>

                {/* Inline button stack preview */}
                {(postButtons.some((b) => b.text.trim()) ||
                  (postAutoBuy && selectedProduct)) && (
                  <div className="space-y-1.5">
                    {postButtons
                      .filter((b) => b.text.trim())
                      .map((b, i) => (
                        <div
                          key={i}
                          className="min-h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center text-xs font-semibold text-[var(--violet-ink)]"
                        >
                          {b.text}
                        </div>
                      ))}
                    {postAutoBuy && selectedProduct && (
                      <div className="min-h-9 px-3 rounded-lg border border-[var(--violet-brand)]/40 bg-[var(--surface)] flex items-center justify-center text-xs font-semibold text-[var(--violet-ink)]">
                        Buy Now — {formatPriceUsdt(selectedProduct.priceCents)}
                      </div>
                    )}
                  </div>
                )}

                {previewLength > previewLimit && (
                  <div className="rounded-lg bg-[var(--warning-bg)] text-[var(--warning-ink)] px-3 py-2 text-[11px] font-semibold">
                    {hasSingleMedia
                      ? t("chCaptionLimitWarning")
                      : t("chMessageLimitWarning")}
                  </div>
                )}
              </div>
            </aside>
          </div>
        ) : (
          <form onSubmit={handleBulkImport} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  {t("chTargetChannelLabel")}
                </label>
                <select
                  required
                  value={bulkChannelId}
                  onChange={(e) => setBulkChannelId(e.target.value)}
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                >
                  <option value="">-- Select channel --</option>
                  {data?.channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.name} ({ch.slotTimes.join(", ")})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  {t("chBulkFormatLabel")}
                </label>
                <select
                  value={bulkFormat}
                  onChange={(e) =>
                    setBulkFormat(
                      e.target.value as "auto" | "csv" | "json" | "lines"
                    )
                  }
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                >
                  <option value="auto">Auto-detect</option>
                  <option value="csv">
                    CSV (content,media_url,product_slug,...)
                  </option>
                  <option value="json">JSON Array</option>
                  <option value="lines">Text Blocks (---) or Lines</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  {t("chDefaultProductLabel")}
                </label>
                <select
                  value={bulkDefaultProductId}
                  onChange={(e) => setBulkDefaultProductId(e.target.value)}
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                >
                  <option value="">{t("chNoLinkedProduct")}</option>
                  {data?.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.titleEn} ({formatPriceUsdt(p.priceCents)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex items-center gap-2 px-3.5 min-h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--violet-brand)] font-semibold text-[var(--ink)] cursor-pointer">
                <UploadSimple size={14} weight="bold" aria-hidden="true" />
                <span>{t("chUploadFileBtn")}</span>
                <input
                  type="file"
                  accept=".csv,.json,.txt"
                  onChange={(e) => void handleBulkFileUpload(e)}
                  className="sr-only"
                />
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBulkFormat("csv");
                    setBulkRawText(SAMPLE_BULK_CSV);
                  }}
                  className="min-h-8 px-3 rounded-md border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--violet-brand)] text-[11px] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  Load CSV Sample
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkFormat("json");
                    setBulkRawText(SAMPLE_BULK_JSON);
                  }}
                  className="min-h-8 px-3 rounded-md border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--violet-brand)] text-[11px] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  Load JSON Sample
                </button>
              </div>
            </div>

            <textarea
              rows={7}
              required
              value={bulkRawText}
              onChange={(e) => setBulkRawText(e.target.value)}
              placeholder="Paste CSV rows, JSON array, or posts separated by --- (up to 10,000 posts per batch)..."
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-mono-code text-[var(--ink)]"
            />

            {/* Optional Shared Batch Media Attachment */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3 text-xs">
              <div className="font-semibold text-[var(--ink)]">
                {t("chBulkSharedMediaLabel")}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  {bulkSharedMedia ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                      <span className="truncate font-semibold text-[var(--ink)]">
                        {bulkSharedMedia.mediaFileName} (
                        {formatFileBytes(bulkSharedMedia.mediaSizeBytes)})
                      </span>
                      <button
                        type="button"
                        onClick={() => setBulkSharedMedia(null)}
                        className="text-[var(--danger)] font-semibold cursor-pointer shrink-0"
                      >
                        {t("chRemoveMediaBtn")}
                      </button>
                    </div>
                  ) : (
                    <label className="min-h-10 px-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--violet-brand)] font-semibold text-[var(--ink)] cursor-pointer">
                      <UploadSimple size={14} weight="bold" aria-hidden="true" />
                      <span>
                        {uploadingMedia
                          ? t("chUploadingMedia")
                          : t("chBulkAttachFileBtn")}
                      </span>
                      <input
                        type="file"
                        disabled={uploadingMedia}
                        accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm,.pdf,.zip,.txt,.csv,.json,.docx,.xlsx,.md"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void uploadMediaFile(f, "bulk", "auto");
                        }}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>
                <input
                  type="url"
                  disabled={Boolean(bulkSharedMedia)}
                  value={bulkDefaultUrl}
                  onChange={(e) => setBulkDefaultUrl(e.target.value)}
                  placeholder={t("chBulkSharedUrlPlaceholder")}
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--ink)] disabled:opacity-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  {t("chBulkStrategyLabel")}
                </label>
                <select
                  value={bulkStrategy}
                  onChange={(e) =>
                    setBulkStrategy(
                      e.target.value as "channel_slots" | "interval_minutes"
                    )
                  }
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                >
                  <option value="channel_slots">{t("chStrategySlots")}</option>
                  <option value="interval_minutes">
                    {t("chStrategyInterval")}
                  </option>
                </select>
              </div>
              {bulkStrategy === "interval_minutes" && (
                <div>
                  <label className="block font-semibold text-[var(--ink)] mb-1">
                    {t("chIntervalMinutesLabel")}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={43200}
                    value={bulkIntervalMins}
                    onChange={(e) => setBulkIntervalMins(e.target.value)}
                    className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono-code text-[var(--ink)]"
                  />
                </div>
              )}
              <div>
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  {t("chStartAtLabel")}
                </label>
                <input
                  type="datetime-local"
                  value={bulkStartAt}
                  onChange={(e) => setBulkStartAt(e.target.value)}
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-2 text-[var(--ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkShuffle}
                  onChange={(e) => setBulkShuffle(e.target.checked)}
                  className="size-4 accent-[var(--violet-cta)]"
                />
                <span>{t("chOptShuffle")}</span>
              </label>
              <label className="inline-flex items-center gap-2 text-[var(--ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkAutoBuy}
                  onChange={(e) => setBulkAutoBuy(e.target.checked)}
                  className="size-4 accent-[var(--violet-cta)]"
                />
                <span>{t("chOptAutoBuy")}</span>
              </label>
              <label className="inline-flex items-center gap-2 text-[var(--ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkSkipOos}
                  onChange={(e) => setBulkSkipOos(e.target.checked)}
                  className="size-4 accent-[var(--violet-cta)]"
                />
                <span>{t("chOptSkipOos")}</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={busy || uploadingMedia || !data?.channels.length}
              className="min-h-11 px-5 inline-flex items-center gap-2 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              <UploadSimple size={16} weight="bold" aria-hidden="true" />
              <span>{t("chBulkImportBtn")}</span>
            </button>
          </form>
        )}
      </section>

      {/* Card 4: Scheduled Queue & History */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)]">
              {t("chQueueTitle")} ({data?.pagination.total ?? 0})
            </h3>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {t("chQueueSubtitle")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || (data?.stats.failedPosts ?? 0) === 0}
              onClick={() =>
                callAction(
                  { action: "retry_failed", channelId: filterChannelId },
                  (json) =>
                    t("chRetriedCount", {
                      count: Number(json.retriedCount ?? 0),
                    })
                )
              }
              className="min-h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--violet-brand)] text-xs font-semibold text-[var(--ink)] disabled:opacity-50 cursor-pointer"
            >
              {t("chRetryFailedBtn")}
            </button>
            <button
              type="button"
              disabled={busy || (data?.stats.failedPosts ?? 0) === 0}
              onClick={() =>
                callAction(
                  {
                    action: "bulk_delete_posts",
                    channelId: filterChannelId,
                    status: "failed",
                  },
                  (json) =>
                    t("chBulkDeletedCount", {
                      count: Number(json.deletedCount ?? 0),
                    })
                )
              }
              className="min-h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--danger)] text-xs font-semibold text-[var(--danger)] disabled:opacity-50 cursor-pointer"
            >
              {t("chClearFailedBtn")}
            </button>
            <button
              type="button"
              disabled={busy || (data?.stats.scheduledPosts ?? 0) === 0}
              onClick={() => {
                if (!window.confirm(t("chClearScheduledConfirm"))) return;
                void callAction(
                  {
                    action: "bulk_delete_posts",
                    channelId: filterChannelId,
                    status: "scheduled",
                  },
                  (json) =>
                    t("chBulkDeletedCount", {
                      count: Number(json.deletedCount ?? 0),
                    })
                );
              }}
              className="min-h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--danger)] text-xs font-semibold text-[var(--danger)] disabled:opacity-50 cursor-pointer"
            >
              {t("chClearScheduledBtn")}
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <select
            value={filterChannelId}
            onChange={(e) => {
              setFilterChannelId(e.target.value);
              setPage(1);
            }}
            className="min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
          >
            <option value="all">All Channels</option>
            {data?.channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value as ChannelPostStatus | "all");
              setPage(1);
            }}
            className="min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
          >
            <option value="all">All Statuses</option>
            <option value="scheduled">Scheduled</option>
            <option value="sent">Sent</option>
            <option value="draft">Draft</option>
            <option value="skipped_oos">Skipped (Out of Stock)</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <input
            type="search"
            value={filterSearch}
            onChange={(e) => {
              setFilterSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t("chSearchPlaceholder")}
            className="min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--ink)]"
          />
        </div>

        {/* Inline Post Editor */}
        {editingPost && (
          <form
            onSubmit={handleSavePostEdit}
            className="rounded-xl border border-[var(--violet-brand)]/40 bg-[var(--bg)] p-4 space-y-3 text-xs"
          >
            <div className="font-bold text-sm text-[var(--ink)]">
              {t("chEditPostTitle")} ({editingPost.channelName})
            </div>
            <textarea
              rows={4}
              required
              value={editPostContent}
              onChange={(e) => setEditPostContent(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] font-mono-code text-[var(--ink)]"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  {t("chExactDateTimeLabel")}
                </label>
                <input
                  type="datetime-local"
                  value={editPostSchedAt}
                  onChange={(e) => setEditPostSchedAt(e.target.value)}
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  Status
                </label>
                <select
                  value={editPostStatus}
                  onChange={(e) =>
                    setEditPostStatus(e.target.value as ChannelPostStatus)
                  }
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)]"
                >
                  <option value="scheduled">Scheduled</option>
                  <option value="draft">Draft</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[var(--ink)] mb-1">
                  {t("chImageUrlLabel")}
                </label>
                <input
                  type="url"
                  disabled={Boolean(editUploadedMedia)}
                  value={editPostImageUrl}
                  onChange={(e) => setEditPostImageUrl(e.target.value)}
                  className="w-full min-h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)] disabled:opacity-50"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="min-h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--violet-brand)] font-semibold text-[var(--ink)] cursor-pointer">
                <UploadSimple size={13} weight="bold" aria-hidden="true" />
                <span>{t("chReplaceMediaBtn")}</span>
                <input
                  type="file"
                  disabled={uploadingMedia}
                  accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm,.pdf,.zip,.txt,.csv,.json,.docx,.xlsx,.md"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadMediaFile(f, "edit", "auto");
                  }}
                  className="sr-only"
                />
              </label>
              {editUploadedMedia && (
                <span className="inline-flex items-center gap-2 text-[var(--ink)]">
                  <strong>{editUploadedMedia.mediaFileName}</strong>
                  <button
                    type="button"
                    onClick={() => {
                      setEditUploadedMedia(null);
                      setEditPostMediaType("none");
                    }}
                    className="text-[var(--danger)] font-semibold cursor-pointer"
                  >
                    {t("chRemoveMediaBtn")}
                  </button>
                </span>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="min-h-10 px-4 rounded-lg bg-[var(--violet-cta)] hover:bg-[var(--violet-cta-hover)] text-white font-semibold cursor-pointer"
              >
                {t("pmSaveAction")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingPost(null);
                  setEditUploadedMedia(null);
                }}
                className="min-h-10 px-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] font-semibold text-[var(--ink)] cursor-pointer"
              >
                {t("pmCancelAction")}
              </button>
            </div>
          </form>
        )}

        {/* Table */}
        {!data?.posts.length ? (
          <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg)] p-6 text-xs text-[var(--ink-muted)]">
            {t("chQueueEmpty")}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--surface-subtle)] text-[var(--ink)]">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Schedule / Sent</th>
                  <th className="px-3 py-2.5 font-semibold">Channel</th>
                  <th className="px-3 py-2.5 font-semibold">Post Preview</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {data.posts.map((post) => {
                  const preview = post.contentHtml
                    .replace(/<[^>]+>/g, " ")
                    .replace(/\s+/g, " ")
                    .trim();
                  const effectivePreviewUrl =
                    post.mediaPreviewUrl ?? post.imageUrl;
                  return (
                    <tr key={post.id} className="align-top">
                      <td className="px-3 py-2.5 whitespace-nowrap text-[var(--ink-muted)] tabular-nums">
                        <div className="font-mono-code">
                          {new Date(post.scheduledAt).toLocaleString()}
                        </div>
                        <div className="text-[11px] opacity-80">
                          {post.source}
                          {post.sentAt
                            ? ` · sent ${new Date(post.sentAt).toLocaleTimeString()}`
                            : ""}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-semibold text-[var(--ink)]">
                          {post.channelName}
                        </div>
                        {post.productTitle && (
                          <div className="text-[11px] text-[var(--violet-brand)] truncate max-w-[160px]">
                            {post.productTitle}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 max-w-md">
                        <div className="text-[var(--ink)] line-clamp-2">
                          {preview}
                        </div>
                        <MediaKindBadge
                          mediaType={post.mediaType}
                          previewUrl={effectivePreviewUrl}
                          fileName={post.mediaFileName}
                        />
                        {post.lastError && (
                          <div className="text-[11px] text-[var(--danger)] mt-1 break-words">
                            {post.lastError}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            post.status === "sent"
                              ? "bg-[var(--mint-bg)] text-[var(--mint-ink)]"
                              : post.status === "failed"
                                ? "bg-[var(--danger-bg)] text-[var(--danger)]"
                                : post.status === "skipped_oos"
                                  ? "bg-[var(--warning-bg)] text-[var(--warning-ink)]"
                                  : post.status === "scheduled"
                                    ? "bg-[var(--surface-subtle)] text-[var(--violet-ink)] border border-[var(--violet-brand)]/30"
                                    : "bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
                          }`}
                        >
                          {post.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {post.status !== "sent" &&
                            post.status !== "processing" && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy || !data.configured}
                                  onClick={() =>
                                    callAction(
                                      { action: "send_post_now", id: post.id },
                                      t("chPostPublishedNow")
                                    )
                                  }
                                  title="Publish Now"
                                  aria-label="Publish post now"
                                  className="min-h-8 px-2 rounded-md border border-[var(--violet-brand)]/40 text-[11px] font-semibold text-[var(--violet-ink)] hover:bg-[var(--violet-cta)] hover:text-white disabled:opacity-50 cursor-pointer"
                                >
                                  <PaperPlaneTilt
                                    size={13}
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setEditingPost(post);
                                    setEditPostContent(post.contentHtml);
                                    setEditPostSchedAt(
                                      toLocalDateTimeInputValue(
                                        new Date(post.scheduledAt)
                                      )
                                    );
                                    setEditPostStatus(post.status);
                                    setEditPostImageUrl(post.imageUrl ?? "");
                                    setEditPostMediaType(post.mediaType);
                                    setEditUploadedMedia(
                                      post.mediaFilePath && post.mediaPreviewUrl
                                        ? {
                                            mediaType:
                                              post.mediaType === "none"
                                                ? "photo"
                                                : post.mediaType,
                                            mediaFilePath: post.mediaFilePath,
                                            mediaFileName:
                                              post.mediaFileName ||
                                              post.mediaFilePath,
                                            mediaMimeType:
                                              post.mediaMimeType ||
                                              "application/octet-stream",
                                            mediaSizeBytes:
                                              post.mediaSizeBytes ?? 0,
                                            previewUrl: post.mediaPreviewUrl,
                                          }
                                        : null
                                    );
                                  }}
                                  title="Edit"
                                  aria-label="Edit queued post"
                                  className="min-h-8 px-2 rounded-md border border-[var(--border)] text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--violet-brand)] cursor-pointer"
                                >
                                  <PencilSimple size={13} aria-hidden="true" />
                                </button>
                              </>
                            )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              callAction(
                                { action: "delete_post", id: post.id },
                                t("chPostDeleted")
                              )
                            }
                            title="Delete"
                            aria-label="Delete queued post"
                            className="min-h-8 px-2 rounded-md border border-[var(--border)] text-[11px] font-semibold text-[var(--danger)] hover:border-[var(--danger)] cursor-pointer"
                          >
                            <Trash size={13} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span className="tabular-nums">
              Page {page} of {totalPages} ({data?.pagination.total ?? 0} total)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
