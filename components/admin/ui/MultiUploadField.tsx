"use client";

// An ordered list of files: several at once, each with progress, drag to reorder.
//
//   <MultiUploadField label="Screenshots" purpose="screenshot" value={shots} onChange={setShots}
//     uploads={uploads} onBusyChange={setBusy} />

import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import type { Prepare } from "@/lib/admin/image-prep";
import { useSessionUploads, type SessionUploads } from "@/lib/admin/session-uploads";
import type { AssetDTO, UploadPurpose } from "@/lib/admin/upload";
import { acceptFor, describeAccept } from "@/lib/admin/upload-core";
import { Icon } from "../icons";
import { BrokenNote } from "./Broken";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { SortableGrid, SortableList } from "./SortableList";
import { useDropZone } from "./UploadField";
import { useUploadLimits } from "./UploadLimits";
import { AssetPreview, assetFacts } from "./UploadParts";
import { UploadProgressRow } from "./UploadProgressRow";
import { useUploadQueue } from "./use-upload-queue";

export function MultiUploadField({
  purpose,
  value,
  onChange,
  label,
  hint,
  uploads: external,
  prepare,
  disabled,
  max,
  onBusyChange,
}: {
  purpose: UploadPurpose;
  value: AssetDTO[];
  onChange: (assets: AssetDTO[]) => void;
  label: string;
  hint?: ReactNode;
  uploads?: SessionUploads;
  prepare?: Prepare;
  disabled?: boolean;
  max?: number;
  onBusyChange?: (busy: boolean) => void;
}) {
  const limits = useUploadLimits();
  const uploads = useSessionUploads(external);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  // Two files can finish before the parent re-renders, so appends go through this.
  const valueRef = useRef(value);
  valueRef.current = value;

  const emit = (next: AssetDTO[]) => {
    // The server refuses a list that still holds a broken file, so any change leaves them behind.
    valueRef.current = next.filter((a) => !a.broken);
    onChange(valueRef.current);
  };

  const chosen = useRef(new Map<string, number>());

  const { jobs, add, cancel, retry } = useUploadQueue({
    purpose,
    limits,
    prepare,
    concurrency: 2,
    onDone: (asset, key) => {
      uploads.track(asset);
      chosen.current.set(asset.id, key);
      // Files keep the order they were chosen in, however they finish.
      const list = valueRef.current;
      const at = list.findIndex((a) => (chosen.current.get(a.id) ?? -1) > key);
      emit(at < 0 ? [...list, asset] : [...list.slice(0, at), asset, ...list.slice(at)]);
    },
  });

  const busy = jobs.some((j) => j.phase !== "error");
  const busyListener = useRef(onBusyChange);
  busyListener.current = onBusyChange;
  useEffect(() => busyListener.current?.(busy), [busy]);
  // A field removed mid-upload must not leave the form waiting for it.
  const busyNow = useRef(busy);
  busyNow.current = busy;
  useEffect(() => () => void (busyNow.current && busyListener.current?.(false)), []);

  const room = max === undefined ? Infinity : max - value.length - jobs.length;
  const full = room <= 0;
  const choose = (files: File[]) => {
    if (!disabled && files.length) add(files.slice(0, Math.max(0, room)));
  };
  const zone = useDropZone(choose, disabled);

  const remove = (asset: AssetDTO) => {
    uploads.discard(asset.id);
    emit(valueRef.current.filter((a) => a.id !== asset.id));
  };
  const reorder = (ids: string[]) => emit(ids.map((key) => valueRef.current.find((a) => a.id === key)!));
  const browse = () => input.current?.click();
  const grid = purpose !== "download-file";

  const addTile = !full && (
    <button
      type="button"
      onClick={browse}
      disabled={disabled}
      className={cx(
        "flex w-full items-center justify-center gap-3 border border-dashed text-[14px] transition-colors disabled:opacity-40",
        grid ? "aspect-[8/5] flex-col !gap-2 rounded-2xl" : "min-h-[76px] rounded-full px-4",
        zone.over ? "border-orange bg-orange/10" : "border-white/20 hover:border-orange-light/60",
      )}
    >
      <Icon name={grid ? "imagePlus" : "upload"} size={20} className="text-orange-light" />
      <span className="font-semibold text-ink">{grid ? "Add" : "Drop files here or browse"}</span>
    </button>
  );

  return (
    <div {...zone.handlers} role="group" aria-labelledby={`${id}-label`} className="flex min-w-0 flex-col gap-3">
      <span id={`${id}-label`} className="text-[13px] text-muted">
        {label}
      </span>

      {grid ? (
        <SortableGrid
          items={value}
          getLabel={(a) => a.originalName}
          onReorder={reorder}
          disabled={disabled}
          after={addTile && <li>{addTile}</li>}
          renderItem={(asset, { handle, index, overlay }) => (
            <figure className={cx("m-0 flex flex-col gap-1", overlay && "p-2")}>
              <span className="relative block">
                <AssetPreview src={asset.url ?? asset.blurDataUrl} kind={asset.kind} ext={asset.ext} className="aspect-[8/5] w-full rounded-2xl" />
                {index === 0 && (
                  <span className="absolute left-2 top-2 rounded-full bg-base/80 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[.16em] text-orange-light">
                    First
                  </span>
                )}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => remove(asset)}
                  aria-label={`Remove ${asset.originalName}`}
                  className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-base/80 text-ink hover:bg-danger hover:text-[#1a0505] lg:right-2 lg:top-2 lg:h-8 lg:w-8 disabled:pointer-events-none disabled:opacity-40"
                >
                  <Icon name="close" size={14} />
                </button>
              </span>
              <figcaption className="flex min-w-0 items-center gap-0.5 text-[12.5px] text-muted">
                {handle}
                <span className="truncate" title={`${asset.originalName} · ${assetFacts(asset)}`}>
                  {asset.originalName}
                </span>
              </figcaption>
            </figure>
          )}
        />
      ) : (
        <>
          <SortableList
            items={value}
            getLabel={(a) => a.originalName}
            onReorder={reorder}
            disabled={disabled}
            className="flex flex-col gap-2.5"
            renderItem={(asset, { handle }) => (
              <div className="flex items-center gap-2 rounded-full bg-gradient-to-r from-orange/[.1] via-white/[.02] to-teal/[.08] py-2.5 pl-2 pr-3">
                {handle}
                <AssetPreview src={null} kind={asset.kind} ext={asset.ext} className="hidden h-12 w-12 flex-none rounded-full sm:flex" />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate text-[14px] font-semibold text-ink">{asset.originalName}</span>
                  <span className="font-mono text-[11px] uppercase tracking-[.14em] text-muted">{assetFacts(asset)}</span>
                </span>
                <IconButton icon="trash" tone="danger" variant="solid" label={`Remove ${asset.originalName}`} disabled={disabled} onClick={() => remove(asset)} />
              </div>
            )}
          />
          {addTile}
        </>
      )}

      {value
        .filter((asset) => asset.broken)
        .map((asset) => (
          <BrokenNote
            key={asset.id}
            name={asset.originalName}
            action={
              <Button variant="secondary" size="sm" icon="upload" onClick={browse} disabled={disabled}>
                Upload again
              </Button>
            }
          />
        ))}

      {jobs.map((job) => (
        <UploadProgressRow key={job.key} job={job} onCancel={() => cancel(job.key)} onRetry={() => retry(job.key)} />
      ))}

      <input
        ref={input}
        type="file"
        multiple
        accept={acceptFor(purpose)}
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        disabled={disabled}
        onChange={(event) => {
          choose(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      <p className="m-0 font-mono text-[11px] uppercase leading-relaxed tracking-[.14em] text-mono">{describeAccept(purpose, limits)} each</p>
      {hint && <p className="m-0 text-[12.5px] text-mono">{hint}</p>}
    </div>
  );
}
