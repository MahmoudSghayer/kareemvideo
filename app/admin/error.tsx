"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/admin/ui/Button";

export default function AdminError({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const [retrying, startTransition] = useTransition();
  // The screen failed on the server, so it has to be asked for again, not only re-rendered. In one
  // transition, this screen stays up until the answer is in.
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <div role="alert" className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="m-0 font-anton text-[40px] font-normal uppercase text-ink">Dropped frame</h1>
      <p className="m-0 max-w-[40ch] text-body">This screen failed to load. What you had already saved is safe.</p>
      <Button onClick={retry} loading={retrying} icon="refresh">
        Try again
      </Button>
    </div>
  );
}
