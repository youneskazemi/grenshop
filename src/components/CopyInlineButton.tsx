"use client";

import { useState } from "react";
import { Check, Copy } from "@phosphor-icons/react";
import { useCopyToast } from "@/components/ToastProvider";

export function CopyInlineButton({
  value,
  copyLabel,
  copiedLabel,
}: {
  value: string;
  copyLabel: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);
  const copyWithToast = useCopyToast();

  const handleCopy = async () => {
    if (!(await copyWithToast(value))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] hover:border-[#8B5CF6] text-xs font-semibold text-[var(--ink)] cursor-pointer shrink-0"
    >
      {copied ? (
        <>
          <Check size={13} weight="bold" aria-hidden="true" />
          <span>{copiedLabel}</span>
        </>
      ) : (
        <>
          <Copy size={13} weight="bold" aria-hidden="true" />
          <span>{copyLabel}</span>
        </>
      )}
    </button>
  );
}
