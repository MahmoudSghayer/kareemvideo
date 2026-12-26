"use client";

// The public card, drawn by the public component from the form's unsaved values. It is laid out at
// the width it has on the site and scaled down to the column, so type, wrapping and crop all match.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon, Panel } from "@/components/admin/ui";
import { ProjectCard, type ProjectCardData } from "@/components/work/ProjectCard";
import { cx } from "@/lib/admin/cx";
import type { LaidOutCard } from "@/lib/content/layout";
import type { AssetDTO } from "@/lib/content/types";
import { mediaOf, type CutDraft } from "./draft";

const clamp = (min: number, value: number, max: number) => Math.min(max, Math.max(min, value));

/** The card's width on the home page in this window (components/Work.tsx). */
function siteWidth(featured: boolean): number {
  const view = document.documentElement.clientWidth;
  const content = Math.min(view, 1400) - 2 * clamp(18, view * 0.05, 64);
  if (featured || window.innerWidth <= 720) return content;
  return (content - clamp(16, window.innerWidth * 0.02, 26)) / 2;
}

function useObjectUrl(file: File | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setUrl(null);
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

function Scaled({ card }: { card: LaidOutCard<ProjectCardData> }) {
  const frame = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const featured = card.variant === "feature";
  const [size, setSize] = useState({ width: 0, scale: 1, height: 0 });

  // Before paint: unmeasured, the card is drawn at full size over the column for a frame.
  // (Client only, as the editor loads this file with ssr: false.)
  useLayoutEffect(() => {
    const measure = () => {
      const available = frame.current?.clientWidth ?? 0;
      if (!available) return;
      const width = siteWidth(featured);
      sheet.current!.style.width = `${width}px`;
      const scale = Math.min(1, available / width);
      setSize({ width, scale, height: sheet.current!.offsetHeight * scale });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(frame.current!);
    observer.observe(sheet.current!);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [featured]);

  return (
    <div ref={frame} className="pointer-events-none relative w-full" style={{ height: size.height || undefined }}>
      {/* The public page's inherited text settings, not the dashboard's. */}
      <div
        ref={sheet}
        data-cut-preview=""
        dir="ltr"
        className="absolute left-0 top-0 text-left font-normal normal-case tracking-normal"
        style={{
          width: size.width || undefined,
          transform: `scale(${size.scale})`,
          transformOrigin: "top left",
          fontFamily: 'var(--font-archivo), "Archivo", system-ui, sans-serif',
          fontSize: 16,
          lineHeight: 1.5,
          color: "#F2EFE8",
        }}
      >
        <ProjectCard card={card} preview />
      </div>
    </div>
  );
}

export function CutPreview({
  draft,
  pending,
  position,
  total,
}: {
  draft: CutDraft;
  /** A preview picture that is still on its way to storage. */
  pending: File | null;
  position: number;
  total: number;
}) {
  const [open, setOpen] = useState(false);
  const local = useObjectUrl(pending);
  // A broken file has no URL and is left off the site, so the preview leaves it off too.
  const served = (asset: AssetDTO | null) => (asset?.url ? { ...asset, url: asset.url } : null);
  const media = served(mediaOf(draft));
  const pad = (n: number) => String(n).padStart(2, "0");
  const card: LaidOutCard<ProjectCardData> = {
    item: {
      rating: null,
      title: draft.title.trim() || "New cut",
      metaLine: draft.metaLine.trim() || null,
      badge: draft.badge.trim() || null,
      tags: draft.tags,
      palette: draft.palette,
      mediaType: draft.mediaType,
      media,
      cover: local
        ? { url: local, width: 0, height: 0, blurDataUrl: null }
        : draft.cover?.url
          ? { url: draft.cover.url, width: draft.cover.width ?? 0, height: draft.cover.height ?? 0, blurDataUrl: draft.cover.blurDataUrl }
          : null,
      externalUrl: draft.externalUrl.trim() || null,
      isFeatured: draft.isFeatured,
    },
    ...(draft.isFeatured
      ? { variant: "feature", colSpan: 12, aspect: "21 / 9" }
      : { variant: "medium", colSpan: 6, aspect: "16 / 11" }),
    revealDelay: 0,
    indexLabel: `${pad(position)} / ${pad(total)}`,
    showCta: true,
  };

  return (
    <Panel className="!gap-4 !p-4">
      <span className="hidden px-2 pt-2 font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono md:block">
        On the site
      </span>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 items-center justify-between gap-3 px-2 font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono md:hidden"
      >
        Preview
        <Icon name="chevronDown" size={16} className={cx("transition-transform", open && "rotate-180")} />
      </button>
      <div className={cx(!open && "hidden md:block")}>
        <Scaled card={card} />
      </div>
    </Panel>
  );
}
