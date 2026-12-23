"use client";

// Detail pages name themselves in the top bar: <Breadcrumb label={item.title} />

import { createContext, useContext, useEffect } from "react";

export const BreadcrumbContext = createContext<(label: string | null) => void>(() => {});

export function Breadcrumb({ label }: { label: string }) {
  const set = useContext(BreadcrumbContext);
  useEffect(() => {
    set(label);
    return () => set(null);
  }, [label, set]);
  return null;
}
