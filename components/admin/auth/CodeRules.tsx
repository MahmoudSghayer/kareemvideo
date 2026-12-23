"use client";

import { cx } from "@/lib/admin/cx";
import { codeStrength, policyChecklist, type CheckState } from "@/lib/admin/code-strength";
import { Icon } from "../icons";

export function codeRules(code: string, confirm: string, current?: string) {
  const rules = policyChecklist(code);
  const compare = (ready: boolean, ok: boolean): CheckState => (!ready ? "pending" : ok ? "met" : "unmet");
  if (current !== undefined) {
    rules.push({ label: "Different from the current code", state: compare(Boolean(code && current), code.normalize("NFC") !== current.normalize("NFC")) });
  }
  rules.push({ label: "Both entries match", state: compare(Boolean(confirm), code === confirm) });
  return rules;
}

export function CodeChecklist({ code, confirm, current, compact }: { code: string; confirm: string; current?: string; compact?: boolean }) {
  return (
    <ul aria-label="Code requirements" className={cx("m-0 grid list-none gap-x-4 gap-y-3 p-0", !compact && "sm:grid-cols-2")}>
      {codeRules(code, confirm, current).map((rule) => (
        <li key={rule.label} className={cx("flex items-center gap-2.5 text-[13.5px]", rule.state === "met" ? "text-ink" : rule.state === "unmet" ? "text-danger" : "text-muted")}>
          <span
            aria-hidden="true"
            className={cx(
              "flex h-5 w-5 flex-none items-center justify-center rounded-full",
              rule.state === "met" && "bg-success/[.14] text-success",
              rule.state === "unmet" && "bg-danger/[.14]",
              rule.state === "pending" && "border border-dashed border-white/[.28]",
            )}
          >
            {rule.state === "met" && <Icon name="check" size={12} strokeWidth={2.4} />}
            {rule.state === "unmet" && <Icon name="close" size={11} strokeWidth={2.4} />}
          </span>
          {rule.label}
          <span className="sr-only">: {rule.state === "met" ? "done" : "not yet"}</span>
        </li>
      ))}
    </ul>
  );
}

export function StrengthBar({ code }: { code: string }) {
  const { score, label } = codeStrength(code);
  return (
    <div className="-mt-2 flex items-center gap-3">
      <span aria-hidden="true" className="h-1 flex-1 overflow-hidden rounded-full bg-white/[.07]">
        <span className="block h-full w-full bg-brand transition-[clip-path] duration-200" style={{ clipPath: `inset(0 ${100 - score * 100}% 0 0 round 999px)` }} />
      </span>
      <span aria-live="polite" className={cx("min-w-[9ch] text-right font-mono text-[11px] font-medium uppercase tracking-[.2em]", label === "Strong" ? "text-teal" : "text-mono")}>
        <span className="sr-only">Strength: </span>
        {label}
      </span>
    </div>
  );
}
