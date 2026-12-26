"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { localized } from "@/components/util/inLang";
import { useLang } from "@/providers/LangProvider";
import { Reveal } from "@/components/util/Reveal";
import { SectionTag } from "@/components/util/SectionTag";
import { SplitHeading } from "@/components/util/SplitHeading";
import { Aurora } from "@/components/util/Aurora";
import { ProjectCard, cutAction } from "@/components/work/ProjectCard";
import { layoutPortfolio } from "@/lib/content/layout";
import type { PublicCategory, PublicPortfolioItem } from "@/lib/content/types";
import { prefersReducedMotion } from "@/lib/motion/env";

const Lightbox = dynamic(() => import("@/components/work/Lightbox").then((m) => m.Lightbox), {
  ssr: false,
});

const anton = "var(--font-anton), sans-serif";
const ALL = "all";
const FADE_MS = 180;
const HASH = "#cut=";

export function Work({
  items,
  categories,
  archiveHref,
  reviewsOn,
}: {
  items: PublicPortfolioItem[];
  categories: PublicCategory[];
  archiveHref: string;
  /** Known with the page, so the viewer is laid out right from its first paint. */
  reviewsOn: boolean;
}) {
  const { t, lang } = useLang();
  const [filter, setFilter] = useState(ALL);
  const [shown, setShown] = useState(ALL);
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const opener = useRef<string | null>(null);

  const chips = categories
    .map((c) => ({
      id: c.id,
      name: localized(lang, c.name, c.nameAr),
      count: items.filter((i) => i.categoryId === c.id).length,
    }))
    .filter((c) => c.count > 0);

  const cards = useMemo(
    () => layoutPortfolio(shown === ALL ? items : items.filter((i) => i.categoryId === shown)),
    [items, shown]
  );

  useEffect(() => {
    if (filter === shown) return;
    const id = window.setTimeout(() => setShown(filter), prefersReducedMotion() ? 0 : FADE_MS);
    return () => window.clearTimeout(id);
  }, [filter, shown]);

  // The address is the source of truth: deep links, Back and Forward all go through here.
  useEffect(() => {
    const read = () => {
      const slug = location.hash.startsWith(HASH) ? location.hash.slice(HASH.length) : null;
      const found = items.some((i) => i.slug === slug && cutAction(i) === "view");
      setOpenSlug(found ? slug : null);
    };
    read();
    window.addEventListener("popstate", read);
    window.addEventListener("hashchange", read);
    return () => {
      window.removeEventListener("popstate", read);
      window.removeEventListener("hashchange", read);
    };
  }, [items]);

  useEffect(() => {
    if (openSlug) {
      opener.current ??= openSlug;
      return;
    }
    const slug = opener.current;
    opener.current = null;
    if (!slug) return;
    document
      .querySelector<HTMLElement>(`[data-cut="${CSS.escape(slug)}"] [data-proj-hit]`)
      ?.focus({ preventScroll: true });
  }, [openSlug]);

  const open = (slug: string) => {
    history.pushState({ kaCut: true }, "", HASH + slug);
    setOpenSlug(slug);
  };
  const step = useCallback((slug: string) => {
    history.replaceState({ kaCut: Boolean(history.state?.kaCut) }, "", HASH + slug);
    setOpenSlug(slug);
  }, []);
  const close = useCallback(() => {
    if (history.state?.kaCut) history.back();
    else history.replaceState({}, "", location.pathname + location.search);
    setOpenSlug(null);
  }, []);

  const viewable = cards.map((c) => c.item).filter((i) => cutAction(i) === "view");
  // A cut reached by address may sit outside the current filter.
  const list = viewable.some((i) => i.slug === openSlug)
    ? viewable
    : items.filter((i) => cutAction(i) === "view");
  const filtering = chips.length > 1;

  return (
    <section
      id="work"
      style={{
        position: "relative",
        padding: "clamp(80px,12vh,150px) clamp(18px,5vw,64px)",
        maxWidth: 1400,
        margin: "0 auto",
        isolation: "isolate",
      }}
    >
      <Aurora warm="12% 62%" cool="88% 30%" />
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: 24,
          marginBottom: filtering ? 34 : 56,
        }}
      >
        <div>
          <SectionTag num="02" labelKey="sec_work" />
          <SplitHeading
            style={{
              margin: 0,
              fontFamily: anton,
              fontWeight: 400,
              fontSize: "clamp(34px,6vw,84px)",
              lineHeight: 0.95,
              letterSpacing: "-.01em",
              textTransform: "uppercase",
              color: "#F2EFE8",
            }}
            parts={[{ text: t("work_h") }]}
          />
        </div>
        {archiveHref ? (
          <Reveal
            as="a"
            href={archiveHref}
            target="_blank"
            rel="noopener"
            data-btn
            data-magnetic
            data-cursor="behance"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 9,
              padding: "13px 22px",
              border: "1px solid rgba(255,255,255,.2)",
              borderRadius: 100,
              color: "#F2EFE8",
              fontWeight: 600,
              fontSize: 14,
            }}
          >
            {t("work_all")}
          </Reveal>
        ) : null}
      </div>

      {filtering ? (
        <Reveal data-chips>
          <div role="group" aria-label={t("work_filter_label")} data-chip-row>
            {[{ id: ALL, name: t("work_filter_all"), count: items.length }, ...chips].map((c) => (
              <button
                key={c.id}
                type="button"
                data-chip
                aria-pressed={filter === c.id}
                onClick={() => setFilter(c.id)}
              >
                {c.name}
                <span data-count>{c.count}</span>
              </button>
            ))}
          </div>
        </Reveal>
      ) : null}

      {items.length ? (
        <div
          data-work-grid
          data-fading={filter !== shown || undefined}
          style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "clamp(16px,2vw,26px)" }}
        >
          {cards.map((card) => (
            <div key={card.item.id} data-cut={card.item.slug} style={{ display: "contents" }}>
              <ProjectCard card={card} onOpen={() => open(card.item.slug)} />
            </div>
          ))}
        </div>
      ) : (
        <p data-work-empty>{t("work_empty")}</p>
      )}

      {openSlug ? <Lightbox items={list} slug={openSlug} reviewsOn={reviewsOn} onStep={step} onClose={close} /> : null}
    </section>
  );
}
