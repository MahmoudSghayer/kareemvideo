"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import { Icon } from "../icons";
import { Spinner } from "../ui/Spinner";
import { AuthBadge, AuthCard, AuthFrame, AuthTitle } from "./AuthFrame";
import { LockedNotice, UnlockForm, useUnlock, type SessionState } from "./Unlock";

export function LoginScreen({ next }: { next: string }) {
  const [checking, setChecking] = useState(true);
  const unlock = useUnlock({
    ready: !checking,
    // Full navigation so every server component sees the new cookie.
    onUnlocked: () => window.location.assign(next),
    onNotConfigured: () => window.location.assign("/admin/setup"),
  });
  const { lock } = unlock;
  const { start } = lock;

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
        else {
          // A pause that was already running when the page was (re)loaded.
          if (state.retryAfterSeconds) start(state.retryAfterSeconds);
          setChecking(false);
        }
      })
      .catch(() => live && setChecking(false));
    return () => {
      live = false;
    };
  }, [next, start]);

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
            <LockedNotice lock={lock} resetAdvice="The setup token resets the code, using the link below." />
          ) : (
            <>
              <AuthBadge icon={<Icon name="lock" size={24} />} />
              <AuthTitle title="Welcome back">Enter your access code to open the studio.</AuthTitle>
            </>
          )}
          <UnlockForm unlock={unlock} label="Unlock studio" />
          <div className={cx("flex justify-center", !lock.locked && "border-t border-white/[.07] pt-4")}>{resetLink}</div>
        </AuthCard>
      )}
    </AuthFrame>
  );
}
