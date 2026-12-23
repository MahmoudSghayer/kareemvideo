"use client";

import { useState } from "react";
import { api, isApiError } from "@/lib/admin/api";
import { useToast } from "../ui/Toast";

/** Sign out. A full navigation drops every piece of client state with it. */
export function useLock() {
  const toast = useToast();
  const [locking, setLocking] = useState(false);
  const lock = async () => {
    setLocking(true);
    try {
      await api.post("/api/admin/auth/logout");
      window.location.assign("/admin/login");
    } catch (error) {
      setLocking(false);
      toast.error("Could not lock the studio", isApiError(error) ? error.message : undefined);
    }
  };
  return { lock, locking };
}
