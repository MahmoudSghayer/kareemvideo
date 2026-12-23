"use client";

import type { UploadError, UploadProgress } from "@/lib/admin/upload";
import { Icon } from "../icons";
import { Button } from "./Button";
import { ProgressBar } from "./Feedback";
import { ProgressRing, progressLine } from "./UploadParts";

export interface UploadJobView {
  name: string;
  phase: "preparing" | "uploading" | "error";
  progress: UploadProgress | null;
  error: UploadError | null;
}

/** One file on its way up, or the reason it did not make it. */
export function UploadProgressRow({
  job,
  onCancel,
  onRetry,
  children,
}: {
  job: UploadJobView;
  onCancel: () => void;
  onRetry: () => void;
  children?: React.ReactNode;
}) {
  const fraction = job.progress?.fraction ?? 0;
  if (job.phase === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-4 rounded-2xl border border-danger/30 bg-danger/[.07] p-4">
        <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-danger/15 text-danger">
          <Icon name="alert" />
        </span>
        <span className="flex min-w-[180px] flex-1 flex-col gap-0.5">
          <span className="break-all text-[14px] font-semibold text-ink">{job.name}</span>
          <span className="text-[13px] text-body">{job.error?.message}</span>
        </span>
        <span className="flex flex-wrap gap-2">
          {job.error?.retryable && (
            <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
              Retry
            </Button>
          )}
          {children}
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Dismiss
          </Button>
        </span>
      </div>
    );
  }
  const percent = Math.floor(fraction * 100);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <ProgressRing value={fraction} />
      <span className="flex min-w-[180px] flex-1 flex-col gap-2">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-[14.5px] font-semibold text-ink">{job.name}</span>
          <span className="font-anton text-[22px] leading-none text-orange-light">{percent}%</span>
        </span>
        <ProgressBar value={fraction} label={`Uploading ${job.name}`} />
        <span className="font-mono text-[11px] uppercase tracking-[.14em] text-mono">
          {job.phase === "preparing"
            ? "Preparing"
            : !job.progress
              ? "Starting"
              : fraction >= 1
                ? "Checking the file"
                : progressLine(job.progress)}
        </span>
      </span>
      <Button variant="secondary" size="sm" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
