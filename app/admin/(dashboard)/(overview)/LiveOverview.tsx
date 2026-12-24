"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { OverviewScreen } from "@/components/admin/overview/OverviewScreen";
import { api } from "@/lib/admin/api";
import { useResource } from "@/lib/admin/use-resource";
import type { StatsOverview } from "@/lib/content/types";

const STATS = "/api/admin/stats/overview";

/**
 * Opening the Overview runs housekeeping. Its figures are fetched again if that changed
 * anything, or if a file has been removed since they were counted, by whichever request
 * noticed it.
 *
 * Fetched into state, not router.refresh(): on Next 15 the refreshed page sometimes arrives
 * and is never drawn, because React is not woken from the suspended transition.
 */
export function LiveOverview({
  stats,
  broken,
  notice,
}: {
  stats: StatsOverview | null;
  broken: string | null;
  notice: ReactNode;
}) {
  // Nothing to keep current if the figures could not be read at all.
  const { data, reload } = useResource<StatsOverview>(stats && STATS, {
    initialData: stats ?? undefined,
  });
  const rendered = useRef(broken);
  useEffect(() => {
    api
      .post<{ purged: number; changed: number; broken: string }>("/api/admin/system/housekeeping")
      .then(({ purged, changed, broken: now }) => {
        const stale = rendered.current !== null && now !== rendered.current;
        if (stale || purged > 0 || changed > 0) void reload();
      })
      // The server logs what went wrong; the Overview works without it.
      .catch(() => {});
  }, [reload]);
  return <OverviewScreen stats={data ?? null} notice={notice} />;
}
