"use client";

// Bookkeeping for files uploaded while a form is open but not yet saved.
//
//   const uploads = useSessionUploads();
//   <UploadField uploads={uploads} ... />
//   await save(); uploads.release(cover.id);   // attached: never delete it now
//   onCancel={() => uploads.discardAll()}      // abandoned: delete what was uploaded

import { useMemo, useRef } from "react";
import { api } from "./api";

export interface SessionUploads {
  track(asset: { id: string }): void;
  release(id: string): void;
  /** Deletes the file if it was uploaded in this session; ignores everything else. */
  discard(id: string): void;
  discardAll(): void;
}

export function createSessionUploads(
  remove: (id: string) => Promise<unknown> = (id) =>
    api.delete(`/api/admin/assets/${id}`, { keepalive: true }),
): SessionUploads {
  const mine = new Set<string>();
  const discard = (id: string) => {
    // Refusals (the file is attached to something) are fine to ignore.
    if (mine.delete(id)) void remove(id).catch(() => {});
  };
  return {
    track: (asset) => void mine.add(asset.id),
    release: (id) => void mine.delete(id),
    discard,
    discardAll: () => Array.from(mine).forEach(discard),
  };
}

export function useSessionUploads(external?: SessionUploads): SessionUploads {
  const own = useRef<SessionUploads | null>(null);
  return useMemo(() => external ?? (own.current ??= createSessionUploads()), [external]);
}
