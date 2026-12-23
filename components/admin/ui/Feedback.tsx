// Loading, empty, error and progress states.
//
//   if (list.loading) return <ListSkeleton rows={4} />;
//   if (list.error) return <ErrorNote error={list.error} onRetry={list.reload} />;
//   if (!list.data?.length) return <EmptyState icon="videos" title="No cuts yet" line="Add the first one."
//     action={<Button icon="plus">New cut</Button>} />;
import type { ReactNode } from "react";
import type { ApiError } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import { Icon, type IconName } from "../icons";
import { Button } from "./Button";

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cx("ka-skeleton block animate-ka-shimmer", className ?? "h-4 w-full")} />;
}

export function ListSkeleton({ rows = 4, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" className="flex flex-col">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-t border-white/[.07] py-4">
          <Skeleton className="h-10 w-10 flex-none !rounded-full" />
          <span className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </span>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, line, action }: { icon: IconName; title: string; line?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_20%,rgba(255,106,44,.32),rgba(255,106,44,.06)_72%)] text-orange-light">
        <Icon name={icon} size={24} />
      </span>
      <h3 className="m-0 font-anton text-[22px] font-normal uppercase text-ink">{title}</h3>
      {line && <p className="m-0 max-w-[40ch] text-[14px] text-muted">{line}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

/** Renders an ApiError with its field errors. Announced to screen readers when it appears. */
export function ErrorNote({
  error,
  onRetry,
  className,
}: {
  error: ApiError | { message: string; fields?: Record<string, string[]> } | null | undefined;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div role="alert" className={cx(error && "rounded-2xl border border-danger/30 bg-danger/[.08] px-4 py-3 text-[14px] text-ink", className)}>
      {error && (
        <div className="flex flex-wrap items-center gap-3">
          <Icon name="alert" className="text-danger" />
          <div className="min-w-0 flex-1">
            <p className="m-0">{error.message}</p>
            {error.fields && (
              <ul className="m-0 mt-1 list-none p-0 text-[13px] text-muted">
                {Object.entries(error.fields).map(([field, messages]) => (
                  <li key={field}>
                    {field}: {messages.join(" ")}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {onRetry && (
            <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
              Try again
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function ProgressBar({ value, label, className }: { value: number; label: string; className?: string }) {
  const percent = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className={cx("h-2 w-full overflow-hidden rounded-full bg-white/[.07]", className)}>
      {/* Clipped rather than scaled so the brand gradient keeps its proportions. */}
      <div className="h-full w-full bg-brand transition-[clip-path] duration-200" style={{ clipPath: `inset(0 ${100 - percent}% 0 0 round 999px)` }} />
    </div>
  );
}
