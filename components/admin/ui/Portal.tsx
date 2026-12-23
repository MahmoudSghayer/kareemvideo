"use client";

import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Renders into <body> while keeping the dashboard's scoped styles. */
export function Portal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  // A layout effect, so the content exists before any parent effect looks for it.
  useLayoutEffect(() => setMounted(true), []);
  return mounted ? createPortal(<div data-admin="">{children}</div>, document.body) : null;
}
