// Where the visitor's language choice comes from: `?lang=` on the address, else what was stored.
import type { Lang } from "@/lib/i18n";

const KEY = "ka_lang";
const PARAM = "lang";
/** On <html> while the server's English is still on screen for an Arabic visitor. */
export const PENDING = "data-lang-pending";
const GIVE_UP_MS = 4000;

// Runs before first paint, so it repeats chosenLang() in plain script. If the page never takes
// over, the timer brings the English page back rather than leaving it blank or mirrored.
export const LANG_SCRIPT = `(function(){var l;try{l=new URLSearchParams(location.search).get("${PARAM}")}catch(e){}
if(l!=="ar"&&l!=="en"){try{l=localStorage.getItem("${KEY}")}catch(e){}}
if(l!=="ar")return;var d=document.documentElement;d.lang="ar";d.dir="rtl";d.setAttribute("${PENDING}","");
setTimeout(function(){if(d.hasAttribute("${PENDING}")){d.removeAttribute("${PENDING}");d.lang="en";d.dir="ltr"}},${GIVE_UP_MS})})()`;

// For the root 404, where no app takes over: the choice is applied and remembered here. Next puts
// its English title back when it wakes, so the Arabic one is held for as long as that screen is up.
export const notFoundLangScript = (arabicTitle: string) => `(function(){var l;try{l=new URLSearchParams(location.search).get("${PARAM}")}catch(e){}
if(l==="ar"||l==="en"){try{localStorage.setItem("${KEY}",l)}catch(e){}}else{try{l=localStorage.getItem("${KEY}")}catch(e){}}
if(l!=="ar")return;var d=document.documentElement;d.lang="ar";d.dir="rtl";
var t=${JSON.stringify(arabicTitle)},keep=function(){if(document.title!==t)document.title=t};keep();
var o=new MutationObserver(function(){document.querySelector("[data-nf]")?keep():o.disconnect()});
o.observe(document.head,{subtree:true,childList:true,characterData:true})})()`;

export function rememberLang(lang: Lang): void {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    // Storage can be refused; the choice then lasts for this page only.
  }
}

export function chosenLang(): Lang | null {
  const asked = new URLSearchParams(window.location.search).get(PARAM);
  if (asked === "ar" || asked === "en") {
    rememberLang(asked);
    return asked;
  }
  try {
    const stored = localStorage.getItem(KEY);
    return stored === "ar" || stored === "en" ? stored : null;
  } catch {
    return null;
  }
}

/** After the toggle, a leftover `?lang=` would undo the choice on the next reload. */
export function dropLangParam(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(PARAM)) return;
  url.searchParams.delete(PARAM);
  window.history.replaceState(window.history.state, "", url);
}
