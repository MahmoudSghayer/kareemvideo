"use client";

// Asking for the access code: the login screen and the "session ended" dialog share this.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, isApiError } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import { Button } from "../ui/Button";
import { PasswordInput } from "../ui/Input";
import { LockRing, useCountdown } from "./LockRing";

/** What GET /api/admin/auth/session answers. */
export interface SessionState {
  authenticated: boolean;
  pinConfigured: boolean;
  dbConfigured: boolean;
  /** Set while sign-in is paused for this browser. */
  retryAfterSeconds?: number;
}

export function useUnlock({ onUnlocked, onNotConfigured, ready = true }: { onUnlocked: () => void; onNotConfigured: () => void; ready?: boolean }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shake, setShake] = useState(0);
  const lock = useCountdown();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ready && !lock.locked && !busy) input.current?.focus();
  }, [ready, lock.locked, busy]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!code || busy || lock.locked) return;
    setBusy(true);
    setError("");
    try {
      await api.post("/api/admin/auth/login", { pin: code });
      onUnlocked();
    } catch (cause) {
      setBusy(false);
      const failure = isApiError(cause) ? cause : null;
      if (failure?.code === "locked") {
        setCode("");
        lock.start(failure.retryAfterSeconds ?? 60);
      } else if (failure?.code === "invalid_pin") {
        const left = failure.attemptsRemaining ?? 0;
        setError(left > 0 ? `Wrong code. ${left} ${left === 1 ? "attempt" : "attempts"} left.` : "Wrong code. That was the last try; sign-in now pauses.");
        setShake((n) => n + 1);
        setCode("");
      } else if (failure?.code === "not_configured") {
        onNotConfigured();
      } else {
        setError(failure?.code === "network_error" ? failure.message : "Something went wrong. Try again in a moment.");
      }
    }
  };

  return { code, setCode, busy, error, shake, lock, input, submit };
}

type Unlock = ReturnType<typeof useUnlock>;

export function LockedNotice({ lock, resetAdvice, heading: Heading = "h1" }: { lock: Unlock["lock"]; resetAdvice: ReactNode; heading?: "h1" | "h3" }) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <LockRing remaining={lock.remaining} total={lock.total} />
      <Heading className="m-0 mt-4 font-anton text-[40px] font-normal uppercase leading-none text-ink">Too many tries</Heading>
      <p role="alert" className="m-0 max-w-[300px] text-[15px] leading-relaxed text-body">
        Sign-in is paused to keep the studio safe. Try again when the timer ends.
      </p>
      <div className="flex max-w-[300px] flex-col gap-1.5 text-[13.5px] leading-relaxed text-muted">
        <p className="m-0">A browser that has signed in before is not affected by a lock caused by others, so try that one.</p>
        <p className="m-0">{resetAdvice}</p>
      </div>
    </div>
  );
}

export function UnlockForm({ unlock, label }: { unlock: Unlock; label: string }) {
  const { code, setCode, busy, error, shake, lock, input, submit } = unlock;
  return (
    <form onSubmit={submit} method="post" className={cx("flex flex-col gap-6", lock.locked && "!gap-2.5")}>
      {/* Lets password managers file the code under a name. */}
      <input type="text" name="username" autoComplete="username" value="owner" readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
      <div key={shake} className={cx("flex flex-col gap-2", shake > 0 && "animate-ka-shake")}>
        <label htmlFor="access-code" className="text-[13px] text-muted">
          Access code
        </label>
        <PasswordInput
          ref={input}
          id="access-code"
          name="password"
          revealLabel="access code"
          large
          data-autofocus
          autoComplete="current-password"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          disabled={lock.locked}
          placeholder={lock.locked ? "Locked for now" : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby="access-code-error"
        />
        <p id="access-code-error" aria-live="assertive" className={cx("m-0 text-[13.5px] text-danger", (!error || lock.locked) && "sr-only")}>
          {lock.locked ? "" : error}
        </p>
      </div>
      <Button type="submit" size="lg" iconRight={lock.locked ? undefined : "arrowRight"} loading={busy} disabled={lock.locked}>
        {label}
      </Button>
    </form>
  );
}
