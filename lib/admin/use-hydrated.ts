"use client";

import { useEffect, useState } from "react";

/** False during SSR and the first client render; guards anything that depends on locale or clock. */
export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return hydrated;
}
