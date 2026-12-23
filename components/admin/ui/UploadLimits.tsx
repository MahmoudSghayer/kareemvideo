"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { UploadLimits } from "@/lib/storage/file-rules";

const LimitsContext = createContext<UploadLimits | null>(null);

export function UploadLimitsProvider({ limits, children }: { limits: UploadLimits; children: ReactNode }) {
  return <LimitsContext.Provider value={limits}>{children}</LimitsContext.Provider>;
}

/** The server's getUploadLimits(), for uploadFile() and size hints. */
export function useUploadLimits(): UploadLimits {
  const limits = useContext(LimitsContext);
  if (!limits) throw new Error("useUploadLimits needs <UploadLimitsProvider>");
  return limits;
}
