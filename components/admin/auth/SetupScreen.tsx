"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, isApiError } from "@/lib/admin/api";
import { validatePinPolicy } from "@/lib/auth/pin-policy";
import { Icon } from "../icons";
import { Button } from "../ui/Button";
import { CopyButton } from "../ui/Data";
import { Field } from "../ui/Field";
import { PasswordInput } from "../ui/Input";
import { ToastProvider } from "../ui/Toast";
import { AuthBadge, AuthCard, AuthFrame, AuthTitle } from "./AuthFrame";
import { CodeChecklist, StrengthBar } from "./CodeRules";
import { clockLabel, LockRing, useCountdown } from "./LockRing";

const COMMAND = "openssl rand -base64 32";

const backLink = (
  <Link href="/admin/login" className="inline-flex min-h-11 items-center self-center text-[13.5px] text-body underline decoration-white/25 underline-offset-4 hover:text-ink">
    Back to sign-in
  </Link>
);

function Disabled({ reset }: { reset: boolean }) {
  return (
    <AuthCard>
      <AuthBadge icon={<Icon name="key" size={24} />} />
      <AuthTitle title={reset ? "Reset is off" : "Setup is off"}>
        {reset
          ? "To replace a lost access code, switch this page on for a moment."
          : "To create your access code, switch this page on for a moment."}
      </AuthTitle>
      <ol className="m-0 flex list-decimal flex-col gap-3 pl-5 text-[14.5px] leading-relaxed text-body marker:text-orange-light">
        <li>
          In your hosting environment, add a variable called <code className="break-all font-mono text-[13px] text-ink">ADMIN_SETUP_TOKEN</code> with at least
          24 random characters.
        </li>
        <li>Redeploy the site, then come back to this page.</li>
        <li>When you are done, remove the variable to close the page again.</li>
      </ol>
      <div className="flex flex-col gap-2.5">
        <span className="text-[13px] text-muted">This command makes a good token:</span>
        <code className="block select-all overflow-x-auto rounded-2xl border border-white/10 bg-white/[.03] px-4 py-3 font-mono text-[13px] text-teal-light">{COMMAND}</code>
        <CopyButton value={COMMAND} label="Copy command" className="self-start" />
      </div>
      {backLink}
    </AuthCard>
  );
}

function SetupForm({ reset }: { reset: boolean }) {
  const [token, setToken] = useState("");
  const [code, setCode] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ token?: string; code?: string; confirm?: string; form?: string }>({});
  const lock = useCountdown();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || lock.locked) return;
    const policy = validatePinPolicy(code);
    if (!token.trim()) return setErrors({ token: "Paste the setup token." });
    if (!policy.ok) return setErrors({ code: policy.message });
    if (code !== confirm) return setErrors({ confirm: "The two entries do not match." });
    setBusy(true);
    setErrors({});
    try {
      await api.post("/api/admin/auth/setup", { setupToken: token, pin: code });
      window.location.assign("/admin");
    } catch (cause) {
      setBusy(false);
      const failure = isApiError(cause) ? cause : null;
      if (failure?.code === "locked") lock.start(failure.retryAfterSeconds ?? 60);
      else if (failure?.code === "invalid_setup_token") {
        const left = failure.attemptsRemaining;
        setErrors({ token: `That is not the setup token.${left !== undefined ? ` ${left} ${left === 1 ? "attempt" : "attempts"} left.` : ""}` });
      } else if (failure?.fields?.pin) setErrors({ code: failure.fields.pin[0] });
      else if (failure?.code === "setup_disabled") window.location.reload();
      else setErrors({ form: failure?.code === "network_error" ? failure.message : "Something went wrong. Try again in a moment." });
    }
  };

  return (
    <AuthCard>
      {lock.locked ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <LockRing remaining={lock.remaining} total={lock.total} />
          <p role="alert" className="m-0 text-[15px] text-body">
            Too many wrong tokens. Setup is paused until the timer ends.
          </p>
          <span className="sr-only">{clockLabel(lock.remaining)}</span>
        </div>
      ) : (
        <>
          <AuthBadge icon={<Icon name="key" size={24} />} />
          <AuthTitle title={reset ? "Reset access code" : "Set your access code"}>
            {reset ? "Prove it is you with the setup token, then choose a new code." : "Paste the setup token, then choose the code you will sign in with."}
          </AuthTitle>
        </>
      )}
      {reset && (
        <p className="m-0 flex gap-3 rounded-2xl bg-[#FFC15C]/[.1] px-4 py-3 text-[13.5px] leading-relaxed text-ink">
          <Icon name="alert" className="mt-0.5 text-[#FFC15C]" />
          Every signed-in device will be signed out.
        </p>
      )}
      <form onSubmit={submit} method="post" className="flex flex-col gap-5">
        <input type="text" name="username" autoComplete="username" value="owner" readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
        <Field label="Setup token" error={errors.token}>
          <PasswordInput revealLabel="setup token" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} disabled={lock.locked} autoFocus />
        </Field>
        <Field label="New access code" error={errors.code}>
          <PasswordInput revealLabel="new access code" autoComplete="new-password" value={code} onChange={(e) => setCode(e.target.value)} disabled={lock.locked} />
        </Field>
        <StrengthBar code={code} />
        <Field label="Confirm access code" error={errors.confirm}>
          <PasswordInput revealLabel="confirmation" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={lock.locked} />
        </Field>
        <CodeChecklist code={code} confirm={confirm} compact />
        <p aria-live="assertive" className={errors.form ? "m-0 text-[13.5px] text-danger" : "sr-only"}>
          {errors.form}
        </p>
        <Button type="submit" size="lg" loading={busy} disabled={lock.locked} iconRight="arrowRight">
          {reset ? "Reset access code" : "Set access code"}
        </Button>
      </form>
      {reset && backLink}
    </AuthCard>
  );
}

export function SetupScreen({ enabled, reset }: { enabled: boolean; reset: boolean }) {
  return (
    <ToastProvider>
      <AuthFrame>{enabled ? <SetupForm reset={reset} /> : <Disabled reset={reset} />}</AuthFrame>
    </ToastProvider>
  );
}
