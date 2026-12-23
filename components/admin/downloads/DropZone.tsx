"use client";

// Files dropped here (or picked) upload one by one and are handed to `onAsset` to be attached.
import { useRef, type ReactNode } from "react";
import { Icon } from "@/components/admin/icons";
import type { SessionUploads } from "@/components/admin/ui";
import { useDropZone } from "@/components/admin/ui/UploadField";
import { useUploadLimits } from "@/components/admin/ui/UploadLimits";
import { UploadProgressRow } from "@/components/admin/ui/UploadProgressRow";
import { useUploadQueue } from "@/components/admin/ui/use-upload-queue";
import { cx } from "@/lib/admin/cx";
import { formatBytes } from "@/lib/admin/format";
import type { AssetDTO } from "@/lib/admin/upload";
import { acceptFor } from "@/lib/admin/upload-core";

/** An upload that is attached to something as soon as it arrives; unattached files are removed. */
export function useAttachQueue(uploads: SessionUploads, onAsset: (asset: AssetDTO) => Promise<boolean>, concurrency = 1) {
  const limits = useUploadLimits();
  return useUploadQueue({
    purpose: "download-file",
    limits,
    concurrency,
    onDone: (asset) => {
      uploads.track(asset);
      void onAsset(asset).then((attached) => (attached ? uploads.release(asset.id) : uploads.discard(asset.id)));
    },
  });
}

export function DropZone({
  uploads,
  onAsset,
  title,
  note,
  disabled,
  onFiles,
}: {
  uploads: SessionUploads;
  onAsset: (asset: AssetDTO) => Promise<boolean>;
  title: ReactNode;
  note?: ReactNode;
  disabled?: boolean;
  /** Called as files are chosen, before they upload. */
  onFiles?: () => void;
}) {
  const limits = useUploadLimits();
  const input = useRef<HTMLInputElement>(null);
  const { jobs, add, cancel, retry } = useAttachQueue(uploads, onAsset);
  const choose = (files: File[]) => {
    onFiles?.();
    add(files);
  };
  const zone = useDropZone(choose, disabled);
  return (
    <div className="flex flex-col gap-3">
      {jobs.map((job) => (
        <UploadProgressRow key={job.key} job={job} onCancel={() => cancel(job.key)} onRetry={() => retry(job.key)} />
      ))}
      <div {...zone.handlers}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => input.current?.click()}
          className={cx(
            "flex min-h-[76px] w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-[38px] border border-dashed px-5 py-4 text-center transition-colors disabled:opacity-40",
            zone.over
              ? "border-orange bg-orange/10"
              : "border-orange-light/30 bg-[radial-gradient(60%_100%_at_50%_100%,rgba(255,106,44,.12),transparent)] hover:border-orange-light/70",
          )}
        >
          <Icon name="upload" size={19} className="text-orange-light" />
          <span className="text-[14px] font-semibold text-ink">{title}</span>
          <span className="text-[13px] text-muted">
            or browse · up to {formatBytes(limits.downloadBytes)} each{note ? <> · {note}</> : null}
          </span>
        </button>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        accept={acceptFor("download-file")}
        className="sr-only"
        tabIndex={-1}
        aria-label="Add download files"
        onChange={(event) => {
          choose(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
    </div>
  );
}
