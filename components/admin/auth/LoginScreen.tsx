"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, isApiError } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import { Icon } from "../icons";
import { Button } from "../ui/Button";
import { PasswordInput } from "../ui/Input";
import { Spinner } from "../ui/Spinner";
import { AuthBadge, AuthCard, AuthFrame, AuthTitle } from "./AuthFrame";
import { LockRing, useCountdown } from "./LockRing";

interface SessionState {
  authenticated: boolean;
  pinConfigured: boolean;
  dbConfigured: boolean;
}

export function LoginScreen({ next }: { next: string }) {
  const [checking, setChecking] = useState(true);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shake, setShake] = useState(0);
  const lock = useCountdown();
  const input = useRef<HTMLInputElement>(null);

  // The session cookie is SameSite=Strict, so a link from another site arrives without it even
  // when signed in. A same-origin fetch does carry it.
  useEffect(() => {
    let live = true;
    api
      .get<SessionState>("/api/admin/auth/session")
      .then((state) => {
        if (!live) return;
        if (state.authenticated) window.location.replace(next);
        else if (state.dbConfigured && !state.pinConfigured) window.location.replace("/admin/setup");
        else setChecking(false);
      })
      .catch(() => live && setChecking(false));
    return () => {
      live = false;
    };
  }, [next]);

  useEffect(() => {
    if (!checking && !lock.locked && !busy) input.current?.focus();
  }, [checking, lock.locked, busy]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!code || busy || lock.locked) return;
    setBusy(true);
    setError("");
    try {
      await api.post("/api/admin/auth/login", { pin: code });
      // Full navigation so every server component sees the new cookie.
      window.location.assign(next);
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
        window.location.assign("/admin/setup");
      } else {
        setError(failure?.code === "network_error" ? failure.message : "Something went wrong. Try again in a moment.");
      }
    }
  };

  const resetLink = (
    <Link
      href="/admin/setup"
      className={cx(
        "inline-flex min-h-11 items-center text-center text-[13.5px] underline underline-offset-4",
        lock.locked ? "text-orange-light hover:text-ink" : "text-body decoration-white/25 hover:text-ink",
      )}
    >
      Lost the code? Reset with the setup token
    </Link>
  );

  return (
    <AuthFrame locked={lock.locked}>
      {checking ? (
        <div role="status" className="flex flex-col items-center gap-4 py-16 font-mono text-[11px] uppercase tracking-[.2em] text-mono">
          <Spinner size={28} className="text-orange-light" />
          Checking…
        </div>
      ) : (
        <AuthCard className={lock.locked ? "max-lg:!border-0 max-lg:!bg-none max-lg:!p-2 max-lg:!shadow-none" : undefined}>
          {lock.locked ? (
            <div className="flex flex-col items-center gap-4 text-center">
              <LockRing remaining={lock.remaining} total={lock.total} />
              <h1 className="m-0 mt-4 font-anton text-[40px] font-normal uppercase leading-none text-ink">Too many tries</h1>
              <p role="alert" className="m-0 max-w-[300px] text-[15px] leading-relaxed text-body">
                Sign-in is paused to keep the studio safe. Try again when the timer ends.
              </p>
              <div className="flex max-w-[300px] flex-col gap-1.5 text-[13.5px] leading-relaxed text-muted">
                <p className="m-0">A browser that has signed in before is not affected by a lock caused by others, so try that one.</p>
                <p className="m-0">The setup token resets the code, using the link below.</p>
              </div>
            </div>
          ) : (
            <>
              <AuthBadge icon={<Icon name="lock" size={24} />} />
              <AuthTitle title="Welcome back">Enter your access code to open the studio.</AuthTitle>
            </>
          )}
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
              Unlock studio
            </Button>
          </form>
          <div className={cx("flex justify-center", !lock.locked && "border-t border-white/[.07] pt-4")}>{resetLink}</div>
        </AuthCard>
      )}
    </AuthFrame>
  );
}
