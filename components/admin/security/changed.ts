"use client";

// Lets the access code form tell the panels beside it to reload their lists.
import { useEffect } from "react";

const EVENT = "ka:security-changed";

export const securityChanged = () => window.dispatchEvent(new Event(EVENT));

export function useSecurityChanged(reload: () => Promise<void>) {
  useEffect(() => {
    const listen = () => void reload();
    window.addEventListener(EVENT, listen);
    return () => window.removeEventListener(EVENT, listen);
  }, [reload]);
}
