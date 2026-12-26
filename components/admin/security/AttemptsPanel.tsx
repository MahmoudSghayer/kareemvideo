"use client";

import { useState } from "react";
import { cx } from "@/lib/admin/cx";
import type { AttemptDTO } from "@/lib/admin/types";
import { useResource } from "@/lib/admin/use-resource";
import { Button } from "../ui/Button";
import { RelativeTime } from "../ui/Data";
import { EmptyState, ErrorNote } from "../ui/Feedback";
import { Panel } from "../ui/Panel";
import { useSecurityChanged } from "./changed";

const SHOWN = 8;

const LABELS: Record<AttemptDTO["kind"], [ok: string, failed: string]> = {
  login: ["Signed in", "Wrong code"],
  setup: ["Setup token accepted", "Wrong setup token"],
  "change-pin": ["Current code confirmed", "Wrong current code"],
};

export function AttemptsPanel({ initial }: { initial: AttemptDTO[] }) {
  const attempts = useResource<AttemptDTO[]>("/api/admin/auth/attempts", { initialData: initial });
  useSecurityChanged(attempts.reload);
  const [all, setAll] = useState(false);
  const list = attempts.data ?? [];
  return (
    <Panel eyebrow="Last 50" title="Sign-in attempts">
      <ErrorNote error={attempts.error} onRetry={attempts.reload} />
      {list.length === 0 && <EmptyState icon="security" title="Nothing yet" line="Sign-ins and code changes show up here." />}
      <ol className={cx("m-0 list-none p-0", all && "max-h-[520px] overflow-y-auto pr-2")} tabIndex={all ? 0 : undefined} aria-label="Attempts, newest first">
        {(all ? list : list.slice(0, SHOWN)).map((attempt, i) => (
          <li key={`${attempt.createdAt}-${i}`} className="relative flex gap-4 pb-4 last:pb-0">
            <span aria-hidden="true" className="relative flex w-2.5 flex-none justify-center">
              <span className={cx("mt-1.5 h-[9px] w-[9px] rounded-full shadow-[0_0_10px_currentColor]", attempt.success ? "bg-success text-success" : "bg-danger text-danger")} />
              <span className="absolute -bottom-4 top-5 w-px bg-white/10 [li:last-child_&]:hidden" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[14px] font-semibold text-ink">{LABELS[attempt.kind][attempt.success ? 0 : 1]}</span>
              <span className="break-all text-[12.5px] text-muted">From {attempt.ip}</span>
            </span>
            <RelativeTime value={attempt.createdAt} format="stamp" className="flex-none font-mono text-[11px] uppercase tracking-[.14em] text-mono" />
          </li>
        ))}
      </ol>
      {list.length > SHOWN && (
        <Button variant="ghost" size="sm" onClick={() => setAll((v) => !v)} className="self-start" aria-expanded={all}>
          {all ? "Show fewer" : `Show all ${list.length}`}
        </Button>
      )}
    </Panel>
  );
}
