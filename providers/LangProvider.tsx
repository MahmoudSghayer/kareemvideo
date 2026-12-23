"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ar, en, translate, type I18nKey, type Lang } from "@/lib/i18n";
import type { SiteSettings } from "@/lib/content/types";

type Overrides = SiteSettings["textOverrides"];
const NO_OVERRIDES: Overrides = {};

interface LangCtx {
  lang: Lang;
  toggle: () => void;
  t: (key: I18nKey) => string;
}

const Ctx = createContext<LangCtx | null>(null);

export function LangProvider({
  children,
  overrides = NO_OVERRIDES,
}: {
  children: React.ReactNode;
  overrides?: Overrides;
}) {
  const [lang, setLang] = useState<Lang>("en");

  useEffect(() => {
    // Mirror the reference: dir + font family on the #site root; lang on <html>.
    const site = document.getElementById("site");
    if (site) site.setAttribute("dir", lang === "ar" ? "rtl" : "ltr");
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  // Leaving the public site (e.g. to /admin) must not keep Arabic/RTL on <html>.
  useEffect(
    () => () => {
      document.documentElement.lang = "en";
      document.documentElement.dir = "ltr";
    },
    []
  );

  const toggle = useCallback(() => setLang((l) => (l === "en" ? "ar" : "en")), []);
  const t = useCallback(
    (key: I18nKey) => {
      const own = overrides[key];
      if (lang === "ar") return own?.ar || ar[key] || own?.en || en[key];
      return own?.en || en[key];
    },
    [lang, overrides]
  );

  const value = useMemo(() => ({ lang, toggle, t }), [lang, toggle, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLang() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useLang must be used within LangProvider");
  return ctx;
}

// For components the dashboard also renders, where there is no LangProvider.
export function useOptionalLang(): Pick<LangCtx, "lang" | "t"> {
  return useContext(Ctx) ?? ENGLISH;
}

const ENGLISH: Pick<LangCtx, "lang" | "t"> = { lang: "en", t: (key) => translate("en", key) };
