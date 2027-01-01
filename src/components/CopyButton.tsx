"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

interface CopyButtonProps {
  text: string;
  label?: string;
  className?: string;
}

export function CopyButton({ text, label = "Copier", className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        area.remove();
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      className={
        className ??
        "inline-flex items-center gap-1.5 rounded-md border border-line bg-card px-2.5 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.08em] text-ink-soft transition-colors hover:border-ink hover:text-ink"
      }
      aria-label={copied ? "Copié" : label}
    >
      {copied ? <Check aria-hidden className="h-3 w-3 text-green" /> : <Copy aria-hidden className="h-3 w-3" />}
      {copied ? "Copié" : label}
    </button>
  );
}
