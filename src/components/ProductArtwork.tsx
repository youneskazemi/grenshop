"use client";

import { useEffect, useState, type ReactNode } from "react";
import { BrandMark } from "@/components/BrandMark";
import type { BrandId } from "@/lib/product-catalog-meta";

interface ProductArtworkProps {
  imageUrl?: string | null;
  brandId: BrandId;
  brandLabel: string;
  collectionLabel: string;
  title: string;
  variant?: "card" | "detail";
  compact?: boolean;
  badge?: ReactNode;
}

export function ProductArtwork({
  imageUrl,
  brandId,
  brandLabel,
  collectionLabel,
  title,
  variant = "card",
  compact = false,
  badge,
}: ProductArtworkProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const trimmedUrl = imageUrl?.trim();
  const showImage = Boolean(trimmedUrl && !imgFailed);

  if (showImage && trimmedUrl) {
    if (variant === "detail") {
      return (
        <div className="relative h-48 sm:h-56 w-full overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]">
          <img
            src={trimmedUrl}
            alt={title}
            loading="eager"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        </div>
      );
    }

    if (compact) {
      return (
        <div className="relative h-24 w-full overflow-hidden border-b border-[var(--border)] bg-[var(--surface-subtle)]">
          <img
            src={trimmedUrl}
            alt={title}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
          {badge && <div className="absolute top-2 right-2">{badge}</div>}
        </div>
      );
    }

    return (
      <div className="relative h-28 w-full overflow-hidden border-b border-[var(--border)] bg-[var(--surface-subtle)]">
        <img
          src={trimmedUrl}
          alt={title}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
        {badge && <div className="absolute top-2.5 right-2.5">{badge}</div>}
      </div>
    );
  }

  if (variant === "detail") {
    return null;
  }

  if (compact) {
    return (
      <div className="px-3 py-2.5 border-b border-[var(--border)] bg-[var(--surface-subtle)]/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BrandMark brandId={brandId} size="sm" />
          <span className="text-[11px] font-semibold text-[var(--ink)] truncate">
            {brandLabel}
          </span>
        </div>
        {badge && <div className="shrink-0">{badge}</div>}
      </div>
    );
  }

  return (
    <div className="px-5 py-3.5 border-b border-[var(--border)] bg-[var(--surface-subtle)]/60 flex items-center justify-between gap-2.5">
      <div className="flex items-center gap-2.5 min-w-0">
        <BrandMark brandId={brandId} size="md" />
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[var(--ink)] truncate">
            {brandLabel}
          </div>
          <div className="text-xs text-[var(--ink-muted)] truncate">
            {collectionLabel}
          </div>
        </div>
      </div>
      {badge && <div className="shrink-0">{badge}</div>}
    </div>
  );
}
