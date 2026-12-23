"use client";

import { useRef, useState } from "react";
import { useLang } from "@/providers/LangProvider";
import type { I18nKey } from "@/lib/i18n";
import { fileHref } from "./format";

export function DownloadGlyph() {
  return (
    <svg viewBox="0 0 16 16" width="1.05em" height="1.05em" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
    </svg>
  );
}

/**
 * A plain link to the file, so it works without JavaScript. With it, the route is asked first
 * and a refusal is explained here instead of replacing the page with an error.
 */
export function DownloadButton({
  fileId,
  variant,
  children,
  ariaLabel,
}: {
  fileId: string;
  variant: "main" | "solid" | "pill" | "icon" | "text";
  children: React.ReactNode;
  ariaLabel?: string;
}) {
  const { t } = useLang();
  const [error, setError] = useState<I18nKey | null>(null);
  const busy = useRef(false);
  const href = fileHref(fileId);

  async function onClick(e: React.MouseEvent) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      const res = await fetch(href, { method: "HEAD", redirect: "manual", cache: "no-store" });
      // A manual redirect is reported as opaque, with no status of its own.
      if (res.type === "opaqueredirect") window.location.assign(href);
      else if (res.status === 429) setError("dl_err_rate");
      else if (res.status === 404) setError("dl_err_gone");
      else setError("dl_err_down");
    } catch {
      setError("dl_err_down");
    } finally {
      busy.current = false;
    }
  }

  return (
    <>
      <a
        href={href}
        rel="nofollow"
        onClick={onClick}
        aria-label={ariaLabel}
        data-dlget={variant}
        data-btn={variant === "main" || variant === "solid" ? true : undefined}
        data-magnetic={variant === "main" || variant === "solid" ? true : undefined}
      >
        {children}
      </a>
      <span role="status" data-dlmsg>
        {error ? t(error) : ""}
      </span>
    </>
  );
}
