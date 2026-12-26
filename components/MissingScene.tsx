"use client";

import { useEffect } from "react";
import { MissingView } from "@/components/MissingView";
import { useLang } from "@/providers/LangProvider";

/** The 404 inside the public site: its header, its footer and the visitor's language. */
export function MissingScene() {
  const { t } = useLang();

  useEffect(() => {
    document.title = t("nf_title");
  }, [t]);

  return <MissingView h1={t("nf_h1")} h2={t("nf_h2")} p={t("nf_p")} home={t("nf_home")} downloads={t("nf_downloads")} />;
}
