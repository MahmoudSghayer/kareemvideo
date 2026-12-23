"use client";

import { useLock } from "../shell/use-lock";
import { Button } from "../ui/Button";
import { Panel } from "../ui/Panel";

export function SignOutPanel() {
  const { lock, locking } = useLock();
  return (
    <Panel padded={false} className="!flex-row flex-wrap items-center justify-between !gap-4 px-5 py-5 sm:px-8">
      <p className="m-0 text-[14px] text-body">Done for now? Lock the studio and this browser forgets the session.</p>
      <Button variant="secondary" icon="lock" loading={locking} onClick={lock}>
        Lock
      </Button>
    </Panel>
  );
}
