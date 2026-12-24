import { createElement, type ReactNode } from "react";
import { tieMarks, type Lang } from "@/lib/i18n";

const count = (text: string, letters: RegExp) => text.match(letters)?.length ?? 0;
const scriptOf = (text: string): Lang => (count(text, /[\u0600-\u06FF]/g) > count(text, /[A-Za-z]/g) ? "ar" : "en");

/**
 * The owner's words, on a page that may be in the other language. Text that is not in the page's
 * language says so and runs its own way, so its full stop stays at the end of the sentence; the
 * block around it keeps the page's alignment. `content` is for text with links in it: the whole
 * sentence has to be one run, or its pieces would swap places.
 */
export function inLang(text: string, lang: Lang, content: ReactNode = tieMarks(text)): ReactNode {
  const own = scriptOf(text);
  return own === lang || !text ? content : createElement("span", { lang: own, dir: own === "ar" ? "rtl" : "ltr" }, content);
}

/** The version for the page's language, or else the English one, marked as what it is. */
export const localized = (lang: Lang, en: string, ar: string | null | undefined): ReactNode =>
  lang === "ar" && ar ? tieMarks(ar) : inLang(en, lang);
