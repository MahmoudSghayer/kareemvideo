"use client";

// One file, uploaded as soon as it is chosen (click, drop or paste).
//
//   const uploads = useSessionUploads();
//   <UploadField label="Preview image" purpose="cover" value={cover} onChange={setCover}
//     uploads={uploads} onBusyChange={setBusy} />
//
// Images are downscaled for the web first (lib/admin/image-prep.ts); prepare={false} turns that off.
// To feed it a generated file (a video frame): ref.current?.upload(await captureVideoFrame(url)).

import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type ReactNode,
} from "react";
import { cx } from "@/lib/admin/cx";
import type { Prepare } from "@/lib/admin/image-prep";
import { useSessionUploads, type SessionUploads } from "@/lib/admin/session-uploads";
import type { AssetDTO, UploadPurpose } from "@/lib/admin/upload";
import { acceptFor, describeAccept, extensionsFor } from "@/lib/admin/upload-core";
import { Icon } from "../icons";
import { useUploadLimits } from "./UploadLimits";
import { BrokenNote } from "./Broken";
import { Button } from "./Button";
import { AssetPreview, assetFacts, useObjectUrl } from "./UploadParts";
import { UploadProgressRow } from "./UploadProgressRow";
import { useUploadQueue } from "./use-upload-queue";

export interface UploadFieldHandle {
  upload: (file: File | Blob, name?: string) => void;
  browse: () => void;
}

export interface UploadFieldProps {
  purpose: UploadPurpose;
  value: AssetDTO | null;
  onChange: (asset: AssetDTO | null) => void;
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  uploads?: SessionUploads;
  prepare?: Prepare;
  disabled?: boolean;
  /** True while a file is on its way; keep the form's save button disabled meanwhile. */
  onBusyChange?: (busy: boolean) => void;
  /** Extra buttons next to "Upload", e.g. "Use a frame from the video". */
  actions?: ReactNode;
}

export function filesFromClipboard(data: DataTransfer | null): File[] {
  return Array.from(data?.files ?? []);
}

export function useDropZone(onFiles: (files: File[]) => void, disabled?: boolean) {
  const [over, setOver] = useState(false);
  return {
    over,
    handlers: {
      onDragOver: (event: DragEvent) => {
        if (disabled || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setOver(true);
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (event: DragEvent) => {
        if (disabled || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setOver(false);
        onFiles(Array.from(event.dataTransfer.files));
      },
      onPaste: (event: ClipboardEvent) => {
        const files = filesFromClipboard(event.clipboardData);
        if (disabled || !files.length) return;
        event.preventDefault();
        onFiles(files);
      },
    },
  };
}

export const UploadField = forwardRef<UploadFieldHandle, UploadFieldProps>(function UploadField(
  { purpose, value, onChange, label, hint, error, uploads: external, prepare, disabled, onBusyChange, actions },
  ref,
) {
  const limits = useUploadLimits();
  const uploads = useSessionUploads(external);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [canPaste, setCanPaste] = useState(false);
  const [pasteNote, setPasteNote] = useState("");

  const valueRef = useRef(value);
  valueRef.current = value;

  const { jobs, add, cancel, cancelAll, retry } = useUploadQueue({
    purpose,
    limits,
    prepare,
    concurrency: 1,
    onDone: (asset) => {
      uploads.track(asset);
      if (valueRef.current) uploads.discard(valueRef.current.id);
      valueRef.current = asset;
      onChange(asset);
    },
  });
  const job = jobs[0];
  const busy = Boolean(job && job.phase !== "error");

  const busyListener = useRef(onBusyChange);
  busyListener.current = onBusyChange;
  useEffect(() => busyListener.current?.(busy), [busy]);
  // A field removed mid-upload must not leave the form waiting for it.
  const busyNow = useRef(busy);
  busyNow.current = busy;
  useEffect(() => () => void (busyNow.current && busyListener.current?.(false)), []);

  const choose = (files: File[]) => {
    const file = files[0];
    if (!file || disabled) return;
    setPasteNote("");
    cancelAll();
    add([file]);
  };

  const browse = () => input.current?.click();
  useImperativeHandle(ref, () => ({
    browse,
    upload: (file, name) =>
      choose([
        file instanceof File
          ? file
          : new File([file], name ?? `frame.${file.type === "image/png" ? "png" : "jpg"}`, { type: file.type }),
      ]),
  }));

  const zone = useDropZone(choose, disabled);
  const localUrl = useObjectUrl(job?.file ?? null);
  const images = extensionsFor(purpose).includes("png") && purpose !== "download-file";
  const videos = purpose === "portfolio-video";
  const framed = images || videos;

  useEffect(() => setCanPaste(images && typeof navigator.clipboard?.read === "function"), [images]);

  const paste = async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (!type) continue;
        const blob = await item.getType(type);
        return choose([new File([blob], `pasted.${type.split("/")[1]}`, { type })]);
      }
      setPasteNote("There is no image on the clipboard.");
    } catch {
      setPasteNote("The browser blocked the clipboard. Click the box and press Ctrl+V or Cmd+V.");
    }
  };

  const remove = () => {
    if (value) uploads.discard(value.id);
    valueRef.current = null;
    onChange(null);
  };

  const rules = describeAccept(purpose, limits);
  const previewSrc = job ? localUrl : (value?.url ?? value?.blurDataUrl ?? null);
  const previewKind = job ? (videos ? "video" : images ? "image" : "other") : (value?.kind ?? "other");
  const previewExt = job ? (job.name.split(".").pop() ?? "") : (value?.ext ?? "");

  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex min-w-0 flex-col gap-3">
      <span id={`${id}-label`} className="text-[13px] text-muted">
        {label}
      </span>
      <div
        {...zone.handlers}
        tabIndex={-1}
        onClick={(e) => e.currentTarget.focus({ preventScroll: true })}
        className={cx(
          "flex min-w-0 flex-col gap-3 rounded-[20px] outline-offset-4",
          zone.over && "outline outline-2 outline-orange",
        )}
      >
        {framed && (value || job) && (
          <AssetPreview src={previewSrc} kind={previewKind} ext={previewExt} purpose={purpose} className="aspect-video w-full rounded-2xl" />
        )}

        {job ? (
          <UploadProgressRow job={job} onCancel={() => cancel(job.key)} onRetry={() => retry(job.key)}>
            <Button variant="secondary" size="sm" onClick={browse}>
              Choose another
            </Button>
          </UploadProgressRow>
        ) : value ? (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-gradient-to-r from-orange/[.1] via-white/[.02] to-teal/[.08] p-3 pl-4">
            {!framed && <AssetPreview src={null} kind={value.kind} ext={value.ext} purpose={purpose} className="h-12 w-12 flex-none rounded-full" />}
            <span className="flex min-w-[160px] flex-1 flex-col gap-1">
              <span className="break-all text-[14px] font-semibold text-ink">{value.originalName}</span>
              <span className="font-mono text-[11px] uppercase tracking-[.14em] text-muted">{assetFacts(value)}</span>
            </span>
            <span className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" icon="upload" onClick={browse} disabled={disabled}>
                Replace
              </Button>
              {actions}
              <Button variant="danger" size="sm" onClick={remove} disabled={disabled}>
                Remove
              </Button>
            </span>
          </div>
        ) : (
          <div
            className={cx(
              "flex flex-col items-center gap-4 rounded-[24px] border border-dashed px-4 py-7 text-center transition-colors",
              zone.over ? "border-orange bg-orange/[.1]" : "border-orange-light/30 bg-[radial-gradient(70%_80%_at_50%_100%,rgba(255,106,44,.1),transparent)]",
            )}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/[.04] text-orange-light">
              <Icon name={images ? "imagePlus" : "upload"} size={20} />
            </span>
            <span className="text-[14px] text-body">{videos ? "Drop the video here" : images ? "Drop an image here" : "Drop a file here"}</span>
            <span className="flex w-full flex-wrap justify-center gap-2.5">
              <Button size="md" icon="upload" onClick={browse} disabled={disabled}>
                {videos ? "Upload video" : images ? "Upload image" : "Choose file"}
              </Button>
              {canPaste && (
                <Button variant="secondary" icon="clipboard" onClick={paste} disabled={disabled}>
                  Paste from clipboard
                </Button>
              )}
              {actions}
            </span>
          </div>
        )}
      </div>
      {value?.broken && !job && <BrokenNote />}
      <input
        ref={input}
        type="file"
        accept={acceptFor(purpose)}
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        disabled={disabled}
        onChange={(event) => {
          choose(Array.from(event.target.files ?? []));
          // Choosing the same file again must fire again.
          event.target.value = "";
        }}
      />
      <p className="m-0 font-mono text-[11px] uppercase leading-relaxed tracking-[.14em] text-mono">{rules}</p>
      {hint && <p className="m-0 text-[12.5px] text-mono">{hint}</p>}
      <p aria-live="polite" className={cx("m-0 text-[13px] text-danger", !error && !pasteNote && "sr-only")}>
        {error ?? pasteNote}
      </p>
    </div>
  );
});
