"use client";

// Runs a field's uploads: prepare (downscale), upload, report, cancel, retry.

import { useCallback, useEffect, useRef, useState } from "react";
import { prepareForUpload, type Prepare } from "@/lib/admin/image-prep";
import { uploadFile, type AssetDTO, type UploadLimits, type UploadPurpose } from "@/lib/admin/upload";
import { toUploadError } from "@/lib/admin/upload-core";
import type { UploadJobView } from "./UploadProgressRow";

export interface UploadJob extends UploadJobView {
  key: number;
  /** What was chosen; a retry prepares it again. */
  source: File;
  /** What is actually sent. */
  file: File | null;
  /** Waiting for a free slot. */
  queued: boolean;
}

export function useUploadQueue({
  purpose,
  limits,
  prepare,
  concurrency,
  onDone,
}: {
  purpose: UploadPurpose;
  limits: UploadLimits;
  prepare?: Prepare;
  concurrency: number;
  /** `key` grows in the order files were chosen, which is not the order they finish. */
  onDone: (asset: AssetDTO, key: number) => void;
}) {
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  const controllers = useRef(new Map<number, AbortController>());
  const nextKey = useRef(0);
  const latest = useRef({ purpose, limits, prepare, onDone });
  latest.current = { purpose, limits, prepare, onDone };

  const patch = useCallback((key: number, change: Partial<UploadJob>) => {
    setJobs((list) => list.map((job) => (job.key === key ? { ...job, ...change } : job)));
  }, []);

  const run = useCallback(
    async (job: UploadJob) => {
      const controller = new AbortController();
      controllers.current.set(job.key, controller);
      const current = latest.current;
      try {
        const file = await prepareForUpload(job.source, current.purpose, current.prepare);
        if (controller.signal.aborted) return;
        patch(job.key, { file, name: file.name, phase: "uploading" });
        const asset = await uploadFile(file, {
          purpose: current.purpose,
          limits: current.limits,
          signal: controller.signal,
          onProgress: (progress) => patch(job.key, { progress }),
        });
        setJobs((list) => list.filter((j) => j.key !== job.key));
        latest.current.onDone(asset, job.key);
      } catch (error) {
        const failure = toUploadError(error);
        if (failure.code !== "aborted") patch(job.key, { phase: "error", error: failure });
      } finally {
        // A retry may already have replaced this run's controller.
        if (controllers.current.get(job.key) === controller) controllers.current.delete(job.key);
      }
    },
    [patch],
  );

  useEffect(() => {
    let free = concurrency - jobs.filter((j) => !j.queued && j.phase !== "error").length;
    for (const job of jobs) {
      if (free <= 0) break;
      if (!job.queued) continue;
      free--;
      patch(job.key, { queued: false });
      void run(job);
    }
  }, [jobs, concurrency, patch, run]);

  // Leaving the form mid-upload cancels it, which also removes it from the server.
  useEffect(() => {
    const live = controllers.current;
    return () => live.forEach((controller) => controller.abort());
  }, []);

  const fresh = (source: File): UploadJob => ({
    key: ++nextKey.current,
    source,
    file: null,
    name: source.name,
    phase: "preparing",
    progress: null,
    error: null,
    queued: true,
  });

  const add = useCallback((files: File[]) => {
    const added = files.map(fresh);
    setJobs((list) => [...list, ...added]);
  }, []);

  const cancel = useCallback((key: number) => {
    controllers.current.get(key)?.abort();
    setJobs((list) => list.filter((j) => j.key !== key));
  }, []);

  const cancelAll = useCallback(() => {
    controllers.current.forEach((c) => c.abort());
    setJobs([]);
  }, []);

  const retry = useCallback((key: number) => {
    setJobs((list) => list.map((j) => (j.key === key ? { ...fresh(j.source), key } : j)));
  }, []);

  return { jobs, add, cancel, cancelAll, retry };
}
