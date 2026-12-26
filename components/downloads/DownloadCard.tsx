"use client";

import "./downloads.css";
import Image from "next/image";
import { TransitionLink } from "@/components/transition/TransitionLink";
import { inLang, localized } from "@/components/util/inLang";
import { useLang } from "@/providers/LangProvider";
import type { PublicDownloadCard } from "@/lib/content/types";
import { DownloadButton, DownloadGlyph } from "./DownloadButton";
import { FileTypePoster, posterAccent } from "./FileTypePoster";
import { countText, dottedType, metaLine } from "./format";

export function DownloadCard({
  card,
  variant = "grid",
  headingAs: Heading = "h2",
  priority = false,
}: {
  card: PublicDownloadCard;
  variant?: "grid" | "wide";
  headingAs?: "h2" | "h3";
  priority?: boolean;
}) {
  const { t, lang } = useLang();
  const wide = variant === "wide";
  const href = `/downloads/${card.slug}`;
  const category = card.category && localized(lang, card.category.name, card.category.nameAr);
  const version = card.currentVersion;

  return (
    <article data-dlcard={variant} data-panel data-spot>
      {/* One link over the whole card; the download control sits above it. */}
      <TransitionLink href={href} data-dlcover-link data-cursor="open" aria-label={card.title} />
      <div data-dlmedia>
        {card.cover ? (
          <>
            <Image
              src={card.cover.url}
              alt=""
              fill
              priority={priority}
              // Next 15 no longer derives this from `priority`.
              fetchPriority={priority ? "high" : undefined}
              sizes={wide ? "(min-width: 961px) 700px, 100vw" : "(min-width: 961px) 420px, (min-width: 621px) 50vw, 100vw"}
              placeholder={card.cover.blurDataUrl ? "blur" : "empty"}
              blurDataURL={card.cover.blurDataUrl ?? undefined}
              style={{ objectFit: "cover" }}
            />
            <span data-dlscrim />
            <span data-dltype dir="ltr" style={{ "--len": Math.max(dottedType(card.fileTypeLabel).length, 5) } as React.CSSProperties}>
              {dottedType(card.fileTypeLabel)}
            </span>
          </>
        ) : (
          <FileTypePoster label={card.fileTypeLabel} seed={card.slug} size={wide ? "wide" : "card"} />
        )}
      </div>
      <div data-dlbody>
        <div data-dleyebrow>
          {card.isFeatured && wide && <span data-dlpill data-dllabel>{t("dl_featured")}</span>}
          {category && (
            <span data-dllabel style={{ color: wide ? "#8A8F98" : posterAccent(card.slug) }}>
              {category}
            </span>
          )}
        </div>
        <Heading data-dltitle data-own>{inLang(card.title, lang)}</Heading>
        {card.summary && <p data-dlsummary data-own>{inLang(card.summary, lang)}</p>}
        <div data-dlfoot>
          {version && (
            <div data-dlmeta>
              <span dir="ltr">{metaLine(version, card.fileTypeLabel)}</span>
              {card.downloadCount !== null && <span>{countText(card.downloadCount, lang, t)}</span>}
            </div>
          )}
          <div data-dlactions>
            {version?.primaryFileId && (
              <DownloadButton
                fileId={version.primaryFileId}
                variant={wide ? "solid" : "pill"}
                ariaLabel={`${t("dl_download")} ${card.title}`}
              >
                <DownloadGlyph /> {t("dl_download")}
              </DownloadButton>
            )}
            {wide && (
              // The card link already covers this; it is here for the eye and the mouse.
              <TransitionLink href={href} data-dldetails tabIndex={-1} aria-hidden="true">
                {t("dl_details")} <span data-dlarrow>→</span>
              </TransitionLink>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
