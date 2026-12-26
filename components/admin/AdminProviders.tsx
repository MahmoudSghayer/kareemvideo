"use client";

import type { ReactNode } from "react";
import type { UploadLimits } from "@/lib/storage/file-rules";
import { SessionGuard } from "./auth/SessionGuard";
import { ConfirmProvider } from "./ui/ConfirmDialog";
import { ToastProvider } from "./ui/Toast";
import { UploadLimitsProvider } from "./ui/UploadLimits";

export function AdminProviders({ limits, children }: { limits: UploadLimits; children: ReactNode }) {
  return (
    <UploadLimitsProvider limits={limits}>
      <ToastProvider>
        <ConfirmProvider>
          {children}
          <SessionGuard />
        </ConfirmProvider>
      </ToastProvider>
    </UploadLimitsProvider>
  );
}
