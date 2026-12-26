"use client";

// Shared pieces of the upload fields.
import { useEffect, useState } from "react";
import { cx } from "@/lib/admin/cx";
import { formatBytes, formatDuration } from "@/lib/admin/format";
import type { AssetDTO, UploadProgress } from "@/lib/admin/upload";
import { Icon } from "../icons";

export function assetFacts(asset: AssetDTO): string {
  return [
    formatBytes(asset.sizeBytes),
    asset.width && asset.height ? `${asset.width} × ${asset.height}` : null,
    asset.durationSeconds != null ? formatDuration(asset.durationSeconds) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function progressLine(progress: UploadProgress): string {
  const parts = [`${formatBytes(progress.loaded)} of ${formatBytes(progress.total)}`];
  if (progress.bytesPerSecond) parts.push(`${formatBytes(progress.bytesPerSecond)}/s`);
  const left = progress.remainingSeconds;
  if (left != null && left >= 1) {
    parts.push(left < 90 ? `about ${Math.ceil(left)} s left` : `about ${Math.ceil(left / 60)} min left`);
  }
  return parts.join(" · ");
}

export function useObjectUrl(file: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setUrl(null);
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

/** Picture, video still, or a file-type chip. A logo is shown whole, on the dark of the site's logo wall. */
export function AssetPreview({
  src,
  kind,
  ext,
  purpose,
  className,
}: {
  src: string | null;
  kind: AssetDTO["kind"];
  ext: string;
  purpose?: string;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  const box = cx("relative block overflow-hidden bg-white/[.04]", className);
  if (src && !broken && kind === "image") {
    return (
      <span className={cx(box, purpose === "client-logo" && "!bg-[#08090C] !bg-none")}>
        <img src={src} alt="" className={cx("h-full w-full", purpose === "client-logo" ? "object-contain p-[8%]" : "object-cover")} onError={() => setBroken(true)} draggable={false} />
      </span>
    );
  }
  if (src && !broken && kind === "video") {
    return (
      <span className={box}>
        {/* #t makes browsers paint a frame instead of a black box. */}
        <video src={`${src}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover" onError={() => setBroken(true)} />
      </span>
    );
  }
  return (
    <span className={cx(box, "flex flex-col items-center justify-center gap-1 text-orange-light")}>
      <Icon name={kind === "video" ? "videos" : kind === "image" ? "images" : "file"} size={20} />
      <span className="font-mono text-[10px] uppercase tracking-[.16em] text-muted">{ext}</span>
    </span>
  );
}

export function ProgressRing({ value }: { value: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-14 w-14 flex-none items-center justify-center rounded-full"
      style={{ background: `conic-gradient(#FF6A2C ${value * 360}deg, rgba(255,255,255,.08) 0)` }}
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0d0f14] text-ink">
        <Icon name="upload" />
      </span>
    </span>
  );
}
