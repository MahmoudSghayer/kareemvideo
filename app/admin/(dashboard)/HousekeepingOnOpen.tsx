"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { api } from "@/lib/admin/api";

/**
 * Opening the Overview runs housekeeping. Its figures are reloaded if that changed anything, or
 * if a file has been removed since they were counted, by whichever request noticed it.
 */
export function HousekeepingOnOpen({ broken }: { broken: string | null }) {
  const router = useRouter();
  const rendered = useRef(broken);
  useEffect(() => {
    api
      .post<{ purged: number; changed: number; broken: string }>("/api/admin/system/housekeeping")
      .then(({ purged, changed, broken: now }) => {
        const stale = rendered.current !== null && now !== rendered.current;
        if (stale || purged > 0 || changed > 0) router.refresh();
      })
      // The server logs what went wrong; the Overview works without it.
      .catch(() => {});
  }, [router]);
  return null;
}
