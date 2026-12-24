"use client";

// Footage to draft card in one drop: upload each file, grab a frame for videos, create the cut.

import { useCallback, useEffect, useRef, useState } from "react";
import { isLeaving } from "@/components/admin/ui/use-unsaved-changes";
import { Button, Icon, ProgressBar, useToast, useUploadLimits } from "@/components/admin/ui";
import { api } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import { prepareForUpload } from "@/lib/admin/image-prep";
import { captureVideoFrame, uploadFile } from "@/lib/admin/upload";
import { acceptFor, preflight, toUploadError } from "@/lib/admin/upload-core";
import type { PortfolioItemDTO } from "@/lib/content/types";
import { deleteAssetQuietly, frameFile, uploadCover } from "./cover";
import { mediaTypeOfFile, titleFromFilename } from "./model";

type Kind = "video" | "image";

interface Job {
  key: number;
  file: File;
  kind: Kind | null;
  phase: "waiting" | "uploading" | "frame" | "saving" | "error";
  fraction: number;
  error?: string;
}

export function useQuickAdd({ only, onCreated }: { only?: Kind; onCreated: (item: PortfolioItemDTO) => void }) {
  const limits = useUploadLimits();
  const toast = useToast();
  const [jobs, setJobs] = useState<Job[]>([]);
  const nextKey = useRef(0);
  const controllers = useRef(new Map<number, AbortController>());
  const running = useRef(false);
  const created = useRef(onCreated);
  created.current = onCreated;

  const patch = useCallback((key: number, change: Partial<Job>) => {
    setJobs((list) => list.map((job) => (job.key === key ? { ...job, ...change } : job)));
  }, []);

  const refusal = useCallback(
    (file: File, kind: Kind | null): string | null => {
      if (!kind || (only && kind !== only)) {
        const wanted = only === "video" ? "Videos (MP4, WEBM, MOV or M4V)" : only === "image" ? "Images (JPG, PNG, WEBP, AVIF or GIF)" : "Videos and images";
        return `${wanted} can be added here. This file is something else.`;
      }
      // Large photos are downscaled before upload, so only their type is judged here.
      const probe = kind === "image" ? { name: file.name, type: file.type, size: Math.min(file.size, limits.imageBytes) } : file;
      return preflight(probe, `portfolio-${kind}`, limits)?.message ?? null;
    },
    [limits, only],
  );

  const add = useCallback(
    (files: File[]) => {
      const added = files.map((file): Job => {
        const kind = mediaTypeOfFile(file);
        const error = refusal(file, kind);
        return { key: ++nextKey.current, file, kind, fraction: 0, phase: error ? "error" : "waiting", error: error ?? undefined };
      });
      setJobs((list) => [...list, ...added]);
    },
    [refusal],
  );

  const run = useCallback(
    async (job: Job) => {
      const kind = job.kind!;
      const controller = new AbortController();
      controllers.current.set(job.key, controller);
      const { signal } = controller;
      const uploaded: string[] = [];
      try {
        patch(job.key, { phase: "uploading" });
        const file = await prepareForUpload(job.file, `portfolio-${kind}`);
        const media = await uploadFile(file, { purpose: `portfolio-${kind}`, limits, signal, onProgress: (p) => patch(job.key, { fraction: p.fraction }) });
        uploaded.push(media.id);

        let coverAssetId: string | null = null;
        if (kind === "video") {
          patch(job.key, { phase: "frame", fraction: 1 });
          try {
            const frame = await captureVideoFrame(job.file, Math.max(1, (media.durationSeconds ?? 0) * 0.1));
            const cover = await uploadCover(frameFile(frame), limits, { signal });
            uploaded.push(cover.id);
            coverAssetId = cover.id;
          } catch (error) {
            if (signal.aborted) throw error;
            // A codec the browser cannot decode: the draft starts without a picture.
          }
        }
        if (signal.aborted) throw new DOMException("Cancelled", "AbortError");

        patch(job.key, { phase: "saving" });
        const { item } = await api.post<{ item: PortfolioItemDTO }>("/api/admin/portfolio", {
          title: titleFromFilename(job.file.name),
          mediaType: kind,
          mediaAssetId: media.id,
          coverAssetId,
          status: "draft",
        });
        setJobs((list) => list.filter((j) => j.key !== job.key));
        created.current(item);
        toast.success("Draft cut added", item.hasPreview ? item.title : `${item.title} still needs a preview image`);
      } catch (error) {
        uploaded.forEach((id) => void deleteAssetQuietly(id));
        const failure = toUploadError(error);
        if (signal.aborted || failure.code === "aborted") setJobs((list) => list.filter((j) => j.key !== job.key));
        else patch(job.key, { phase: "error", error: failure.message });
      } finally {
        controllers.current.delete(job.key);
      }
    },
    [limits, patch, toast],
  );

  // One file at a time: parallel video uploads only slow each other down.
  useEffect(() => {
    if (running.current) return;
    const next = jobs.find((job) => job.phase === "waiting");
    if (!next) return;
    running.current = true;
    void run(next).finally(() => {
      running.current = false;
      setJobs((list) => [...list]);
    });
  }, [jobs, run]);

  const cancel = useCallback((key: number) => {
    controllers.current.get(key)?.abort();
    setJobs((list) => list.filter((job) => job.key !== key));
  }, []);

  const busy = jobs.some((job) => job.phase !== "error");
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (isLeaving()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  useEffect(() => {
    const live = controllers.current;
    return () => live.forEach((controller) => controller.abort());
  }, []);

  const input = useRef<HTMLInputElement>(null);
  const browse = useCallback(() => input.current?.click(), []);
  const inputProps = {
    ref: input,
    type: "file",
    multiple: true,
    accept: only ? acceptFor(`portfolio-${only}`) : `${acceptFor("portfolio-video")},${acceptFor("portfolio-image")}`,
    className: "sr-only",
    tabIndex: -1,
    "aria-label": "Files to add as cuts",
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      add(Array.from(event.target.files ?? []));
      event.target.value = "";
    },
  } as const;

  return { jobs, add, cancel, browse, inputProps };
}

export type QuickAdd = ReturnType<typeof useQuickAdd>;

/** Files dropped anywhere on the page, except where a closer drop target took them. */
export function usePageDrop(onFiles: (files: File[]) => void) {
  const [over, setOver] = useState(false);
  const latest = useRef(onFiles);
  latest.current = onFiles;
  useEffect(() => {
    let depth = 0;
    const carriesFiles = (event: DragEvent) => Boolean(event.dataTransfer?.types.includes("Files"));
    const inDialog = () => Boolean(document.querySelector('[aria-modal="true"]'));
    const enter = (event: DragEvent) => {
      if (!carriesFiles(event) || inDialog()) return;
      depth++;
      setOver(true);
    };
    const leave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setOver(false);
    };
    const dragover = (event: DragEvent) => {
      if (carriesFiles(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth = 0;
      setOver(false);
      // Without this the browser would open the file and leave the dashboard.
      const taken = event.defaultPrevented;
      event.preventDefault();
      if (!taken && !inDialog()) latest.current(Array.from(event.dataTransfer!.files));
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", dragover);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", dragover);
      window.removeEventListener("drop", drop);
    };
  }, []);
  return over;
}

/** Framed rather than covered, so a picture can still be aimed at a single cut. */
export function DropVeil({ show, title, line = "Each file becomes a draft cut." }: { show: boolean; title: string; line?: string }) {
  if (!show) return null;
  return (
    <div className="pointer-events-none fixed inset-3 z-40 flex items-end justify-center rounded-[30px] border-2 border-dashed border-orange-light/60 bg-orange/[.04] pb-6">
      <div className="ka-panel ka-panel-accent flex items-center gap-4 !rounded-full py-3 pl-3 pr-7">
        <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-cta text-[#160B05] shadow-cta">
          <Icon name="upload" size={22} />
        </span>
        <span className="flex flex-col gap-1">
          <span className="font-anton text-[24px] uppercase leading-none text-ink">{title}</span>
          <span className="text-[13px] text-body">{line}</span>
        </span>
      </div>
    </div>
  );
}

const PHASES: Record<Job["phase"], string> = {
  waiting: "Waiting its turn",
  uploading: "Uploading",
  frame: "Taking a frame for the preview image",
  saving: "Creating the draft",
  error: "Not added",
};

export function QuickAddList({ quick }: { quick: QuickAdd }) {
  if (quick.jobs.length === 0) return null;
  return (
    <ul aria-label="Files being added" className="ka-panel m-0 flex list-none flex-col gap-1 p-2">
      {quick.jobs.map((job) => {
        const failed = job.phase === "error";
        return (
          <li key={job.key} role={failed ? "alert" : undefined} className={cx("flex flex-wrap items-center gap-4 rounded-2xl p-3", failed && "bg-danger/[.07]")}>
            <span className={cx("flex h-11 w-11 flex-none items-center justify-center rounded-full", failed ? "bg-danger/15 text-danger" : "bg-orange/15 text-orange-light")}>
              <Icon name={failed ? "alert" : job.kind === "video" ? "videos" : "images"} />
            </span>
            <span className="flex min-w-[180px] flex-1 flex-col gap-2">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-all text-[14px] font-semibold text-ink">{job.file.name}</span>
                {job.phase === "uploading" && <span className="font-anton text-[20px] leading-none text-orange-light">{Math.floor(job.fraction * 100)}%</span>}
              </span>
              {!failed && <ProgressBar value={job.fraction} label={`Adding ${job.file.name}`} />}
              <span className={failed ? "text-[13px] text-body" : "font-mono text-[11px] uppercase tracking-[.14em] text-mono"}>{failed ? job.error : PHASES[job.phase]}</span>
            </span>
            {job.phase !== "saving" && (
              <Button variant={failed ? "ghost" : "secondary"} size="sm" onClick={() => quick.cancel(job.key)}>
                {failed ? "Dismiss" : "Cancel"}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
