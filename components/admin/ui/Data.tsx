"use client";

// <StatTile label="Videos" value={14} note="2 added this week" />
// <CopyButton value={json} />        <RelativeTime value={row.updatedAt} />

import { useState, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import { formatDateTime, formatRelativeTime, formatStamp } from "@/lib/admin/format";
import { useHydrated } from "@/lib/admin/use-hydrated";
import { Button, type ButtonSize } from "./Button";
import { Tooltip } from "./Menu";

export function StatTile({ label, value, note, className }: { label: string; value: ReactNode; note?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono">{label}</span>
      <span className="font-anton text-[56px] leading-none text-ink">{value}</span>
      {note && <span className="text-[12.5px] text-muted">{note}</span>}
    </div>
  );
}

export function CopyButton({ value, label = "Copy", size = "sm", className }: { value: string; label?: string; size?: ButtonSize; className?: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState("done");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  };
  return (
    <Button variant="secondary" size={size} icon={state === "done" ? "check" : "copy"} onClick={copy} className={className}>
      <span aria-live="polite">{state === "done" ? "Copied" : state === "failed" ? "Select and copy" : label}</span>
    </Button>
  );
}

/** Relative (or "stamp") time, with the exact time on hover and focus. */
export function RelativeTime({ value, format = "relative", className }: { value: string; format?: "relative" | "stamp"; className?: string }) {
  const hydrated = useHydrated();
  // The server does not know the viewer's clock or time zone, so it renders a blank.
  if (!hydrated) return <time dateTime={value} className={className}>{"\u2014"}</time>;
  return (
    <Tooltip content={formatDateTime(value)}>
      <time dateTime={value} tabIndex={0} className={className}>
        {format === "stamp" ? formatStamp(value) : formatRelativeTime(value)}
      </time>
    </Tooltip>
  );
}
