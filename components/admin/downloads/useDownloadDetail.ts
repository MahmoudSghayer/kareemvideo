"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/admin/api";
import type { DownloadDetailDTO } from "@/lib/content/types";

/** For lists whose rows do not carry the files (or the cover) their thumbnail depends on. */
export function useDownloadDetail(id: string, enabled: boolean, updatedAt: string): DownloadDetailDTO | null {
  const [detail, setDetail] = useState<DownloadDetailDTO | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    api
      .get<{ download: DownloadDetailDTO }>(`/api/admin/downloads/${id}`, { signal: controller.signal })
      .then(({ download }) => setDetail(download))
      // A thumbnail is not worth an error message; it keeps its placeholder label.
      .catch(() => {});
    return () => controller.abort();
  }, [id, enabled, updatedAt]);
  return detail;
}
