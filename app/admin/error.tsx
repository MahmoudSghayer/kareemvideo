"use client";

import { Button } from "@/components/admin/ui/Button";

export default function AdminError() {
  return (
    <div role="alert" className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="m-0 font-anton text-[40px] font-normal uppercase text-ink">Dropped frame</h1>
      <p className="m-0 max-w-[40ch] text-body">This screen failed to load. What you had already saved is safe.</p>
      {/* The screen failed on the server: load it again. A full load always ends, either way. */}
      <Button onClick={() => window.location.reload()} icon="refresh">
        Try again
      </Button>
    </div>
  );
}
