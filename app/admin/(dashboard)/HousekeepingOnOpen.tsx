"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api } from "@/lib/admin/api";

/** Opening the Overview runs housekeeping; its figures are reloaded if that changed anything. */
export function HousekeepingOnOpen() {
  const router = useRouter();
  useEffect(() => {
    api
      .post<{ purged: number; changed: number }>("/api/admin/system/housekeeping")
      .then(({ purged, changed }) => {
        if (purged > 0 || changed > 0) router.refresh();
      })
      // The server logs what went wrong; the Overview works without it.
      .catch(() => {});
  }, [router]);
  return null;
}
