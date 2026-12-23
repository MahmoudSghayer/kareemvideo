"use client";

import { useEffect, useRef, useState } from "react";
import { MultiUploadField, Panel, type SessionUploads } from "@/components/admin/ui";
import type { AssetDTO, DownloadDetailDTO } from "@/lib/content/types";
import { MAX_SCREENSHOTS } from "./model";
import type { Mutate } from "./mutate";

export function ScreenshotsPanel({ download, uploads, mutate }: { download: DownloadDetailDTO; uploads: SessionUploads; mutate: Mutate }) {
  const [shots, setShots] = useState(() => download.screenshots.map((s) => s.asset));
  const latest = useRef(shots);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);

  // Adopt the server's list only when nothing of ours is still on its way.
  useEffect(() => {
    if (pending.current) return;
    latest.current = download.screenshots.map((s) => s.asset);
    setShots(latest.current);
  }, [download.screenshots]);

  const change = (next: AssetDTO[]) => {
    latest.current = next;
    setShots(next);
    pending.current++;
    // One at a time, each sending the whole list as it is by then.
    queue.current = queue.current.then(async () => {
      const list = latest.current;
      const ok = await mutate("put", `/api/admin/downloads/${download.id}/screenshots`, { assetIds: list.map((a) => a.id) });
      pending.current--;
      if (ok) list.forEach((a) => uploads.release(a.id));
      else if (!pending.current) {
        latest.current = download.screenshots.map((s) => s.asset);
        setShots(latest.current);
        list.forEach((a) => uploads.discard(a.id));
      }
    });
  };

  return (
    <Panel
      eyebrow="Drag to reorder"
      title="Screenshots"
      actions={
        <span className="font-mono text-[11px] uppercase tracking-[.2em] text-mono">
          {shots.length} image{shots.length === 1 ? "" : "s"}
        </span>
      }
    >
      <MultiUploadField
        label="Shown on the download page in this order, after the cover if there is one."
        purpose="screenshot"
        value={shots}
        onChange={change}
        uploads={uploads}
        max={MAX_SCREENSHOTS}
        hint={
          shots.length >= MAX_SCREENSHOTS
            ? `All ${MAX_SCREENSHOTS} places are taken. Remove one to add another.`
            : `Up to ${MAX_SCREENSHOTS}; anything beyond that is not added. Changes save at once.`
        }
      />
    </Panel>
  );
}
