"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/admin/icons";
import { BrokenNote } from "@/components/admin/ui/Broken";
import { Button, IconButton, useConfirm, type SessionUploads } from "@/components/admin/ui";
import { UploadProgressRow } from "@/components/admin/ui/UploadProgressRow";
import { isApiError } from "@/lib/admin/api";
import { formatBytes } from "@/lib/admin/format";
import { acceptFor } from "@/lib/admin/upload-core";
import type { DownloadFileDTO } from "@/lib/content/types";
import { useAttachQueue } from "./DropZone";
import type { Mutate } from "./mutate";

/** A quiet input that saves itself when left or on Enter. */
function InlineText({
  value,
  onSave,
  label,
  placeholder,
  maxLength,
  list,
}: {
  value: string;
  onSave: (next: string) => Promise<boolean>;
  label: string;
  placeholder: string;
  maxLength: number;
  list?: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = async () => {
    if (draft.trim() !== value) {
      if (!(await onSave(draft.trim()))) setDraft(value);
    }
  };
  return (
    <input
      value={draft}
      list={list}
      aria-label={label}
      placeholder={placeholder}
      maxLength={maxLength}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className="ka-input h-11 w-full min-w-0 flex-none rounded-full px-4 text-[16px] sm:flex-1 lg:h-9 lg:text-[13px]"
    />
  );
}

export function FileRow({
  file,
  handle,
  uploads,
  mutate,
}: {
  file: DownloadFileDTO;
  handle: ReactNode;
  uploads: SessionUploads;
  mutate: Mutate;
}) {
  const confirm = useConfirm();
  const input = useRef<HTMLInputElement>(null);
  const path = `/api/admin/download-files/${file.id}`;
  const name = file.asset.originalName;
  const { jobs, add, cancel, retry } = useAttachQueue(
    uploads,
    (asset) => mutate("patch", path, { assetId: asset.id }, "File replaced"),
    1,
  );
  const save = (field: "label" | "platform") => (next: string) =>
    mutate("patch", path, { [field]: next }, undefined, (error) => isApiError(error) && error.fields?.[field]?.[0]);

  const remove = async () => {
    if (!(await confirm({ title: "Delete file?", body: `“${name}” is removed from this version and from storage.`, confirmLabel: "Delete", tone: "danger" }))) return;
    await mutate("delete", path, undefined, "File deleted");
  };

  return (
    <div data-file={file.id} className="flex flex-col gap-3 rounded-[28px] bg-gradient-to-r from-orange/[.11] via-white/[.025] to-teal/[.09] py-3 pl-1 pr-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {handle}
        <span className="hidden h-11 w-11 flex-none items-center justify-center rounded-full bg-base/70 text-orange-light sm:flex">
          <Icon name="file" size={18} />
        </span>
        <span className="flex min-w-[150px] flex-1 flex-col gap-1">
          <span className="break-all text-[14px] font-semibold text-ink">{name}</span>
          <span className="font-mono text-[11px] uppercase tracking-[.14em] text-muted">
            {formatBytes(file.asset.sizeBytes)} · {file.platform || "All platforms"} · {file.downloadCount} download{file.downloadCount === 1 ? "" : "s"}
          </span>
        </span>
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 px-1 text-[13px] text-ink">
          <input
            type="radio"
            name={`main-${file.versionId}`}
            checked={file.isPrimary}
            onChange={() => mutate("patch", path, { isPrimary: true }, "Main download changed")}
            className="h-[18px] w-[18px] cursor-pointer appearance-none rounded-full border border-white/35 checked:border-[5px] checked:border-orange"
          />
          Main download
        </label>
        <span className="flex gap-2">
          <IconButton icon="refresh" variant="solid" label={`Replace ${name}`} onClick={() => input.current?.click()} disabled={jobs.length > 0} />
          <IconButton icon="trash" tone="danger" variant="solid" label={`Delete ${name}`} onClick={remove} />
        </span>
      </div>
      <div className="flex flex-col gap-2 pl-3 sm:flex-row sm:pl-10">
        <InlineText value={file.label ?? ""} onSave={save("label")} label={`Label for ${name}`} placeholder="Label (optional)" maxLength={80} />
        <InlineText value={file.platform ?? ""} onSave={save("platform")} label={`Platform for ${name}`} placeholder="All platforms" maxLength={40} list="ka-platforms" />
      </div>
      {file.asset.broken && jobs.length === 0 && (
        <BrokenNote
          action={
            <Button variant="secondary" size="sm" icon="upload" onClick={() => input.current?.click()}>
              Replace
            </Button>
          }
        />
      )}
      {jobs.map((job) => (
        <UploadProgressRow key={job.key} job={job} onCancel={() => cancel(job.key)} onRetry={() => retry(job.key)} />
      ))}
      <input
        ref={input}
        type="file"
        accept={acceptFor("download-file")}
        className="sr-only"
        tabIndex={-1}
        aria-label={`Replacement for ${name}`}
        onChange={(event) => {
          add(Array.from(event.target.files ?? []).slice(0, 1));
          event.target.value = "";
        }}
      />
    </div>
  );
}
