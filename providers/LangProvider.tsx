"use client";

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ar, en, tieMarks, translate, type I18nKey, type Lang } from "@/lib/i18n";
import type { SiteSettings } from "@/lib/content/types";
import { chosenLang, dropLangParam, PENDING, rememberLang } from "./lang-boot";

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

  // The server renders English; a stored or requested Arabic is applied once, after hydration.
  const restoring = useRef(false);
  useLayoutEffect(() => {
    if (chosenLang() !== "ar") return;
    restoring.current = true;
    window.kaLangNet?.takeOver();
    // A transition lets parts still waiting for their code hydrate first, without an error.
    startTransition(() => setLang("ar"));
  }, []);

  useLayoutEffect(() => {
    // Until Arabic is in, leave the attributes the boot script set.
    if (restoring.current && lang !== "ar") return;
    restoring.current = false;
    // Mirror the reference: dir + font family on the #site root; lang on <html>.
    const site = document.getElementById("site");
    if (site) site.setAttribute("dir", lang === "ar" ? "rtl" : "ltr");
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.documentElement.removeAttribute(PENDING);
    window.kaLangNet?.done();
  }, [lang]);

  // Leaving the public site (e.g. to /admin) must not keep Arabic/RTL on <html>.
  useEffect(
    () => () => {
      document.documentElement.lang = "en";
      document.documentElement.dir = "ltr";
    },
    []
  );

  const toggle = useCallback(() => {
    const next = lang === "en" ? "ar" : "en";
    rememberLang(next);
    dropLangParam();
    setLang(next);
  }, [lang]);
  const t = useCallback(
    (key: I18nKey) => {
      const own = overrides[key];
      const text = lang === "ar" ? own?.ar || ar[key] || own?.en || en[key] : own?.en || en[key];
      return tieMarks(text);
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
