"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/providers/LangProvider";
import type { I18nKey } from "@/lib/i18n";

const MESSAGES: Record<string, I18nKey> = {
  rate: "dl_err_rate",
  gone: "dl_err_gone",
  down: "dl_err_down",
};

/** Why the visitor is back here, when the download route refused to hand a file over. */
export function RefusedNotice() {
  const { t } = useLang();
  const [message, setMessage] = useState<I18nKey | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const why = url.searchParams.get("refused");
    if (!why || !Object.hasOwn(MESSAGES, why)) return;
    setMessage(MESSAGES[why] ?? null);
    // So that a reload does not repeat it.
    url.searchParams.delete("refused");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  // The next try reports for itself, beside its own button.
  useEffect(() => {
    const clear = (e: MouseEvent) => {
      if ((e.target as Element).closest("[data-dlget]")) setMessage(null);
    };
    document.addEventListener("click", clear, true);
    return () => document.removeEventListener("click", clear, true);
  }, []);

  return (
    <p role="status" data-dlmsg>
      {message ? t(message) : ""}
    </p>
  );
}
