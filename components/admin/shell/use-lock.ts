"use client";

import { useState } from "react";
import { api, isApiError } from "@/lib/admin/api";
import { useConfirm } from "../ui/ConfirmDialog";
import { useToast } from "../ui/Toast";
import { leaveGuardedForms, stayed } from "../ui/use-unsaved-changes";

/** Sign out. A full navigation drops every piece of client state with it. */
export function useLock() {
  const toast = useToast();
  const confirm = useConfirm();
  const [locking, setLocking] = useState(false);
  const lock = async () => {
    const leave = await leaveGuardedForms(() =>
      confirm({
        title: "Lock without saving?",
        body: "Your changes on this page will be lost.",
        confirmLabel: "Lock",
        cancelLabel: "Keep editing",
        tone: "danger",
      }),
    );
    if (!leave) return;
    setLocking(true);
    try {
      await api.post("/api/admin/auth/logout");
      window.location.assign("/admin/login");
    } catch (error) {
      stayed();
      setLocking(false);
      toast.error("Could not lock the studio", isApiError(error) ? error.message : undefined);
    }
  };
  return { lock, locking };
}
