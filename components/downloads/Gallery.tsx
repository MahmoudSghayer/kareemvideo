"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { useLang } from "@/providers/LangProvider";
import type { PublicDownloadDetail } from "@/lib/content/types";
import { FileTypePoster } from "./FileTypePoster";
import { dottedType } from "./format";

export function Gallery({ download }: { download: PublicDownloadDetail }) {
  const { t } = useLang();
  const [picked, setPicked] = useState(0);
  const thumbs = useRef<(HTMLButtonElement | null)[]>([]);
  const { cover, screenshots, title, slug, fileTypeLabel } = download;
  const pictures = cover ? [cover, ...screenshots] : screenshots;

  if (pictures.length === 0) {
    return (
      <div data-dlstage>
        <FileTypePoster label={fileTypeLabel} seed={slug} size="hero" />
      </div>
    );
  }

  const index = Math.min(picked, pictures.length - 1);
  const current = pictures[index];
  const isCover = cover !== null && index === 0;
  const alt = (i: number) => `${title}, ${t("dl_image").replace("{n}", String(i + 1))}`;

  const onKey = (e: React.KeyboardEvent) => {
    const rtl = document.documentElement.dir === "rtl";
    let next: number;
    if (e.key === (rtl ? "ArrowLeft" : "ArrowRight")) next = index + 1;
    else if (e.key === (rtl ? "ArrowRight" : "ArrowLeft")) next = index - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = pictures.length - 1;
    else return;
    e.preventDefault();
    next = (next + pictures.length) % pictures.length;
    setPicked(next);
    thumbs.current[next]?.focus();
  };

  return (
    <div>
      <div data-dlstage>
        <Image
          key={current.url}
          src={current.url}
          alt={alt(index)}
          fill
          priority={index === 0}
          fetchPriority={index === 0 ? "high" : undefined}
          sizes="(min-width: 961px) 900px, 100vw"
          placeholder={current.blurDataUrl ? "blur" : "empty"}
          blurDataURL={current.blurDataUrl ?? undefined}
          // Screenshots are shown whole; a cover is artwork and may be cropped.
          style={{ objectFit: isCover ? "cover" : "contain" }}
        />
        {isCover && (
          <>
            <span data-dlscrim />
            <span data-dltype dir="ltr" style={{ "--len": Math.max(dottedType(fileTypeLabel).length, 5) } as React.CSSProperties}>
              {dottedType(fileTypeLabel)}
            </span>
          </>
        )}
      </div>
      {pictures.length > 1 && (
        <div data-dlthumbs role="group" aria-label={t("dl_gallery")} onKeyDown={onKey}>
          {pictures.map((picture, i) => (
            <button
              key={picture.url}
              ref={(el) => {
                thumbs.current[i] = el;
              }}
              type="button"
              data-dlthumb
              aria-label={alt(i)}
              aria-current={i === index ? "true" : undefined}
              onClick={() => setPicked(i)}
            >
              <Image src={picture.url} alt="" fill sizes="220px" style={{ objectFit: "cover" }} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
