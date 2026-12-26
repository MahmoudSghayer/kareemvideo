"use client";

// The session ended under the owner's feet. Sign in again on top of the screen: leaving it
// would throw away whatever is typed there.
import { useEffect, useRef, useState } from "react";
import { api, onSessionEnded, sessionRestored } from "@/lib/admin/api";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { LockedNotice, UnlockForm, useUnlock, type SessionState } from "./Unlock";

export function SessionGuard() {
  const [ended, setEnded] = useState(false);
  // What had focus on the screen, to give it back; a button that was busy has already lost it.
  const focused = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const remember = (event: FocusEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest("[data-session-ended]")) focused.current = target;
    };
    document.addEventListener("focusin", remember);
    const off = onSessionEnded(() => setEnded(true));
    return () => {
      document.removeEventListener("focusin", remember);
      off();
    };
  }, []);

  if (!ended) return null;
  return (
    <SessionEnded
      onSignedIn={() => {
        sessionRestored();
        setEnded(false);
        setTimeout(() => focused.current?.isConnected && focused.current.focus(), 0);
      }}
    />
  );
}

function toLoginPage() {
  const { pathname, search } = window.location;
  window.location.assign(`/admin/login?next=${encodeURIComponent(pathname + search)}`);
}

function SessionEnded({ onSignedIn }: { onSignedIn: () => void }) {
  const toast = useToast();
  const [notSetUp, setNotSetUp] = useState(false);
  const signedIn = () => {
    onSignedIn();
    toast.success("Signed in again", "Nothing was lost. Save again to keep your changes.");
  };
  const unlock = useUnlock({ onUnlocked: signedIn, onNotConfigured: () => setNotSetUp(true) });
  const latest = useRef(signedIn);
  latest.current = signedIn;
  const start = useRef(unlock.lock.start);

  // Another tab may have signed in already, or the dashboard may have been reset.
  useEffect(() => {
    let live = true;
    api
      .get<SessionState>("/api/admin/auth/session")
      .then((state) => {
        if (!live) return;
        if (state.authenticated) latest.current();
        else if (state.dbConfigured && !state.pinConfigured) setNotSetUp(true);
        else if (state.retryAfterSeconds) start.current(state.retryAfterSeconds);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return (
    // No way to close it: the screen underneath cannot do anything until the owner is back in.
    <Dialog open onClose={() => {}} dismissible={false} title="Session ended" size="sm" role="alertdialog">
      <div data-session-ended="" className="flex flex-col gap-5">
        {notSetUp ? (
          <p className="m-0 text-[14.5px] leading-relaxed text-body">The dashboard is not set up any more. Continue on the sign-in page.</p>
        ) : (
          <>
            {unlock.lock.locked ? (
              <LockedNotice heading="h3" lock={unlock.lock} resetAdvice="The setup token resets the code, from the sign-in page." />
            ) : (
              <p className="m-0 text-[14.5px] leading-relaxed text-body">Enter your access code to carry on. What you typed is still here.</p>
            )}
            <UnlockForm unlock={unlock} label="Unlock studio" />
          </>
        )}
        <Button variant="ghost" onClick={toLoginPage}>
          Go to the sign-in page
        </Button>
      </div>
    </Dialog>
  );
}
