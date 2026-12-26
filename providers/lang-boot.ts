// Where the visitor's language choice comes from: `?lang=` on the address, else what was stored.
import type { Lang } from "@/lib/i18n";

const KEY = "ka_lang";
const PARAM = "lang";
/** On <html> while the server's English is still on screen for an Arabic visitor. */
export const PENDING = "data-lang-pending";
// A slow page is not a dead one. Until the app takes over, wait this long, or a while past
// `load`, which also fires when the scripts were blocked or failed. Once it has, Arabic is coming.
const PATIENCE_MS = 12000;
const AFTER_LOAD_MS = 8000;
const TAKEN_OVER_MS = 15000;

declare global {
  interface Window {
    /** Set by LANG_SCRIPT, for an Arabic visitor only. */
    kaLangNet?: { takeOver: () => void; done: () => void };
  }
}

// Runs before first paint, so it repeats chosenLang() in plain script. If the page never takes
// over, a timer brings the English page back rather than leaving it blank or mirrored.
export const LANG_SCRIPT = `(function(){var l;try{l=new URLSearchParams(location.search).get("${PARAM}")}catch(e){}
if(l!=="ar"&&l!=="en"){try{l=localStorage.getItem("${KEY}")}catch(e){}}
if(l!=="ar")return;var d=document.documentElement;d.lang="ar";d.dir="rtl";d.setAttribute("${PENDING}","");
function up(){if(d.hasAttribute("${PENDING}")){d.removeAttribute("${PENDING}");d.lang="en";d.dir="ltr"}}
var t=setTimeout(up,${PATIENCE_MS}),a,load=function(){a=setTimeout(up,${AFTER_LOAD_MS})},stop=function(){clearTimeout(t);clearTimeout(a);removeEventListener("load",load)};
addEventListener("load",load);
window.kaLangNet={takeOver:function(){stop();t=setTimeout(up,${TAKEN_OVER_MS})},done:stop}})()`;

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
