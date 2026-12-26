"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, isApiError, sessionHasEnded } from "@/lib/admin/api";
import { validatePinPolicy } from "@/lib/auth/pin-policy";
import { CodeChecklist, StrengthBar } from "../auth/CodeRules";
import { clockLabel, useCountdown } from "../auth/LockRing";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { PasswordInput } from "../ui/Input";
import { Panel } from "../ui/Panel";
import { useToast } from "../ui/Toast";
import { securityChanged } from "./changed";

type Errors = { current?: string; next?: string; confirm?: string; form?: string };

export function AccessCodePanel() {
  const router = useRouter();
  const toast = useToast();
  const lock = useCountdown();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || lock.locked) return;
    const policy = validatePinPolicy(next);
    if (!current) return setErrors({ current: "Enter your current code." });
    if (!policy.ok) return setErrors({ next: policy.message });
    if (next !== confirm) return setErrors({ confirm: "The two entries do not match." });
    setBusy(true);
    setErrors({});
    try {
      await api.post("/api/admin/auth/change-pin", { currentPin: current, newPin: next });
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Access code changed", "Every other device was signed out.");
      securityChanged();
      router.refresh();
    } catch (cause) {
      const failure = isApiError(cause) ? cause : null;
      if (failure?.code === "locked") lock.start(failure.retryAfterSeconds ?? 60);
      else if (failure?.code === "invalid_pin") {
        const left = failure.attemptsRemaining;
        setErrors({ current: `That is not your current code.${left !== undefined ? ` ${left} ${left === 1 ? "attempt" : "attempts"} left.` : ""}` });
      } else if (failure?.code === "pin_unchanged") setErrors({ next: "Choose a code that differs from the current one." });
      else if (failure?.fields?.newPin) setErrors({ next: failure.fields.newPin[0] });
      else setErrors({ form: failure?.message ?? "Something went wrong. Try again." });
      // A locked or refused attempt still wrote to the log.
      if (!sessionHasEnded()) {
        securityChanged();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel eyebrow="Access" title="Change access code">
      <form onSubmit={submit} method="post" className="flex flex-col gap-5">
        <input type="text" name="username" autoComplete="username" value="owner" readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
        <Field label="Current code" error={errors.current}>
          <PasswordInput revealLabel="current code" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} disabled={lock.locked} />
        </Field>
        <Field label="New code" error={errors.next}>
          <PasswordInput revealLabel="new code" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} disabled={lock.locked} />
        </Field>
        <StrengthBar code={next} />
        <Field label="Confirm new code" error={errors.confirm}>
          <PasswordInput revealLabel="confirm new code" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={lock.locked} />
        </Field>
        <CodeChecklist code={next} confirm={confirm} current={current} />
        {/* Only the fixed sentence is announced; the clock beside it ticks silently. */}
        <p className={lock.locked || errors.form ? "m-0 text-[13.5px] text-danger" : "sr-only"}>
          <span aria-live="assertive">{lock.locked ? "Too many wrong tries. This form is paused." : errors.form}</span>
          {lock.locked && <span> Try again in {clockLabel(lock.remaining)}.</span>}
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-white/[.07] pt-5">
          <Button type="submit" loading={busy} disabled={lock.locked}>
            Update access code
          </Button>
          <span className="text-[13px] text-muted">Every other device is signed out.</span>
        </div>
      </form>
    </Panel>
  );
}
