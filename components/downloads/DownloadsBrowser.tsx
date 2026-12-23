"use client";

import "./downloads.css";
import { useEffect, useRef, useState } from "react";
import { SectionTag } from "@/components/util/SectionTag";
import { SplitHeading } from "@/components/util/SplitHeading";
import { Aurora } from "@/components/util/Aurora";
import { Reveal } from "@/components/util/Reveal";
import { localized } from "@/components/util/inLang";
import { useLang } from "@/providers/LangProvider";
import type { PublicCategory, PublicDownloadCard } from "@/lib/content/types";
import { DownloadCard } from "./DownloadCard";
import { NeedTool } from "./NeedTool";
import { RefusedNotice } from "./RefusedNotice";

const haystack = (card: PublicDownloadCard) =>
  [card.title, card.summary, ...card.tags, card.category?.name, card.category?.nameAr, card.fileTypeLabel]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();

export function DownloadsBrowser({
  categories,
  items,
}: {
  categories: PublicCategory[];
  items: PublicDownloadCard[];
}) {
  const { t, lang } = useLang();
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const loaded = useRef(false);
  const searchRef = useRef<HTMLInputElement | null>(null);

  // The page is static, so a shared filter is applied here rather than on the server.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get("category") ?? "";
    setCategory(categories.some((c) => c.slug === wanted) ? wanted : "");
    setQuery((params.get("q") ?? "").slice(0, 80));
    loaded.current = true;
    // A link back to the bare page (the nav) keeps this mounted, so it has to clear the filter.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a[href="/downloads"]');
      if (!a) return;
      setCategory("");
      setQuery("");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [categories]);

  const touched = useRef(false);
  useEffect(() => {
    if (!loaded.current || !touched.current) return;
    // Debounced: browsers rate-limit history writes.
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      if (category) url.searchParams.set("category", category);
      else url.searchParams.delete("category");
      if (query.trim()) url.searchParams.set("q", query.trim());
      else url.searchParams.delete("q");
      window.history.replaceState(null, "", url);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [category, query]);

  const pick = (slug: string) => {
    touched.current = true;
    setCategory(slug);
  };
  const search = (value: string) => {
    touched.current = true;
    setQuery(value);
  };

  const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const shown = items.filter((card) => {
    if (category && card.category?.slug !== category) return false;
    const text = haystack(card);
    return terms.every((term) => text.includes(term));
  });
  const featured = shown.filter((c) => c.isFeatured);
  const rest = shown.filter((c) => !c.isFeatured);
  const chips = [{ slug: "", label: t("dl_all") as React.ReactNode }].concat(
    categories.map((c) => ({ slug: c.slug, label: localized(lang, c.name, c.nameAr) })),
  );

  return (
    <section data-dlwrap>
      <Aurora warm="4% 4%" cool="100% 62%" strength={1.3} />
      <SectionTag num="07" labelKey="dl_sec" />
      <SplitHeading
        key={lang}
        as="h1"
        parts={[
          { text: t("dl_h1") },
          {
            text: t("dl_h2"),
            br: true,
            whole: true,
            style: {
              background: "linear-gradient(100deg,#FF6A2C,#FFB07A 42%,#33CFD6)",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
            },
          },
        ]}
        style={{
          margin: "0 0 clamp(30px,4vw,46px)",
          fontFamily: "var(--font-anton), sans-serif",
          fontWeight: 400,
          fontSize: "clamp(38px,7.2vw,102px)",
          lineHeight: 0.95,
          textTransform: "uppercase",
          color: "#F2EFE8",
        }}
      />

      <RefusedNotice />

      {items.length === 0 ? (
        <NeedTool empty />
      ) : (
        <>
          <div data-dltools>
            <div data-dlchips role="group" aria-label={t("dl_filter_label")}>
              {chips.map((c) => (
                <button key={c.slug} type="button" data-dlchip aria-pressed={category === c.slug} onClick={() => pick(c.slug)}>
                  {c.label}
                </button>
              ))}
            </div>
            <label data-dlsearch>
              <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <circle cx="7" cy="7" r="4.5" />
                <path d="m10.5 10.5 3 3" />
              </svg>
              <input
                ref={searchRef}
                type="search"
                value={query}
                maxLength={80}
                onChange={(e) => search(e.target.value)}
                placeholder={t("dl_search")}
                aria-label={t("dl_search")}
              />
            </label>
          </div>

          {shown.length === 0 && (
            <div data-dlnone role="status">
              <span>{t("dl_none")}</span>
              <button
                type="button"
                data-dlghost
                onClick={() => {
                  pick("");
                  search("");
                  searchRef.current?.focus();
                }}
              >
                {t("dl_clear")}
              </button>
            </div>
          )}

          {featured.length > 0 && (
            <div data-dlfeatured>
              {featured.map((card, i) => (
                <Reveal key={card.id}>
                  <DownloadCard card={card} variant="wide" priority={i === 0} />
                </Reveal>
              ))}
            </div>
          )}
          {shown.length > 0 && (
            <div data-dlgrid>
              {rest.map((card, i) => (
                <Reveal key={card.id} delay={(i % 3) * 90}>
                  <DownloadCard card={card} />
                </Reveal>
              ))}
              <Reveal delay={(rest.length % 3) * 90}>
                <NeedTool />
              </Reveal>
            </div>
          )}
        </>
      )}
    </section>
  );
}
