import type { Metadata } from "next";
import { MissingView } from "@/components/MissingView";
import { ar, translate, type I18nKey } from "@/lib/i18n";
import { notFoundLangScript } from "@/providers/lang-boot";

export const metadata: Metadata = { title: translate("en", "nf_title") };

// Both languages are in the markup and the stylesheet shows the one <html lang> names.
const both = (key: I18nKey) => (
  <>
    <span data-nf-lang="en">{translate("en", key)}</span>
    <span data-nf-lang="ar" lang="ar">
      {translate("ar", key)}
    </span>
  </>
);

// An address no route answers. The dashboard shares the layout above this file, so it holds no
// client component of ours. It has no site header or footer: a catch-all route could add those, at
// the price of an empty page until the scripts run.
export default function NotFound() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: notFoundLangScript(ar.nf_title!) }} />
      <div id="site">
        <MissingView h1={both("nf_h1")} h2={both("nf_h2")} p={both("nf_p")} home={both("nf_home")} downloads={both("nf_downloads")} />
      </div>
    </>
  );
}
