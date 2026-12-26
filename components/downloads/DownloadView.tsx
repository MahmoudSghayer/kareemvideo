"use client";

import "./downloads.css";
import { useEffect, useRef, useState } from "react";
import { TransitionLink } from "@/components/transition/TransitionLink";
import { Aurora } from "@/components/util/Aurora";
import { Reveal } from "@/components/util/Reveal";
import { inLang, localized } from "@/components/util/inLang";
import { useLang } from "@/providers/LangProvider";
import type { I18nKey } from "@/lib/i18n";
import type { PublicDownloadDetail, PublicDownloadFile } from "@/lib/content/types";
import { DownloadButton, DownloadGlyph } from "./DownloadButton";
import { RefusedNotice } from "./RefusedNotice";
import { Gallery } from "./Gallery";
import { RichText } from "./RichText";
import { countText, dottedType, formatBytes, formatDate, versionLabel } from "./format";

const fileName = (file: PublicDownloadFile) => file.label || file.filename;

const webLink = (href: string | null) => (href && /^https?:\/\//i.test(href) ? href : null);

/** Sticks under the nav; a panel taller than the window sticks by its bottom edge instead. */
function useStickyTop(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      el.style.setProperty("--top", `${Math.min(92, window.innerHeight - el.offsetHeight - 20)}px`);
    };
    const observer = new ResizeObserver(place);
    observer.observe(el);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [ref]);
}

function FileRow({ file }: { file: PublicDownloadFile }) {
  const { t, lang } = useLang();
  return (
    <li data-dlfile>
      <span data-dlfileicon aria-hidden="true">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
          <path d="M4 1.8h5l3 3v9.4H4zM9 1.8v3h3" />
        </svg>
      </span>
      <span data-dlfiletext>
        <strong data-own>{inLang(fileName(file), lang)}</strong>
        <span dir="ltr">
          {[file.platform, formatBytes(file.sizeBytes)].filter(Boolean).join("\u00a0· ")}
        </span>
      </span>
      <DownloadButton fileId={file.id} variant="icon" ariaLabel={`${t("dl_download")} ${fileName(file)}`}>
        <DownloadGlyph />
      </DownloadButton>
    </li>
  );
}

export function DownloadView({ download }: { download: PublicDownloadDetail }) {
  const { t, lang } = useLang();
  const { currentVersion, versions, fileTypeLabel, downloadCount, description } = download;
  const current = versions.find((v) => v.isCurrent) ?? versions[0];
  const category = download.category && localized(lang, download.category.name, download.category.nameAr);
  const primary = current?.files.find((f) => f.id === currentVersion?.primaryFileId) ?? current?.files[0];
  const docs = webLink(download.docsUrl);
  const github = webLink(download.githubUrl);

  const panelRef = useRef<HTMLElement | null>(null);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const [mainAway, setMainAway] = useState(false);
  useStickyTop(panelRef);

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setMainAway(!entry.isIntersecting));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const ext = primary?.ext.toUpperCase();
  const named = ext && fileTypeLabel.toUpperCase().split(/[^A-Z0-9]+/).includes(ext);
  const type = [dottedType(fileTypeLabel), named ? null : ext]
    .filter(Boolean)
    .join("\u00a0· ");
  const facts: [I18nKey, React.ReactNode][] = currentVersion
    ? [
        ["dl_version", versionLabel(currentVersion.version)],
        ["dl_size", formatBytes(currentVersion.totalSizeBytes)],
        ["dl_type", type],
        ["dl_updated", formatDate(currentVersion.releasedAt, lang)],
        ...(category ? [["dl_category", category] as [I18nKey, React.ReactNode]] : []),
        ...(downloadCount !== null
          ? [["dl_downloads", countText(downloadCount, lang, t)] as [I18nKey, string]]
          : []),
      ]
    : [];

  return (
    <section data-dlwrap data-dlpage>
      <Aurora warm="0% 0%" cool="100% 45%" strength={1.3} />
      <nav data-dlcrumbs data-dllabel aria-label={t("dl_crumbs")}>
        <TransitionLink href="/">{t("dl_home")}</TransitionLink>
        <span aria-hidden="true">/</span>
        <TransitionLink href="/downloads">{t("nav_downloads")}</TransitionLink>
        <span aria-hidden="true">/</span>
        <span aria-current="page">
          <bdi>{download.title}</bdi>
        </span>
      </nav>

      <div data-dllayout>
        <header data-dlhead>
          <div data-dllabel data-dlkicker>
            {category && <span style={{ color: "#33CFD6" }}>{category}</span>}
            {category && <span aria-hidden="true"> · </span>}
            <span dir="ltr">{dottedType(fileTypeLabel)}</span>
          </div>
          <h1 data-own>{inLang(download.title, lang)}</h1>
          {download.summary && <p data-own>{inLang(download.summary, lang)}</p>}
        </header>

        <aside ref={panelRef} data-dlpanel data-panel data-spot>
          <span data-dllabel>{t("dl_latest")}</span>
          {currentVersion && (
            <div data-dlrelease>
              <strong dir="ltr">{versionLabel(currentVersion.version)}</strong>
              <span dir="ltr">{formatBytes(currentVersion.totalSizeBytes)}</span>
            </div>
          )}
          <div ref={mainRef} data-dlmain>
            {primary && (
              <DownloadButton fileId={primary.id} variant="main">
                <DownloadGlyph /> {t("dl_download_free")}
              </DownloadButton>
            )}
            <RefusedNotice />
          </div>
          <span data-dllabel data-dlcentre>{t("dl_no_account")}</span>

          {current && (
            <>
              <span data-dllabel data-dlfileshead>{t("dl_files")}</span>
              <ul data-dlfiles>
                {current.files.map((file) => (
                  <FileRow key={file.id} file={file} />
                ))}
              </ul>
            </>
          )}

          <dl data-dlfacts>
            {facts.map(([key, value]) => (
              <div key={key}>
                <dt data-dllabel>{t(key)}</dt>
                <dd>
                  <bdi>{value}</bdi>
                </dd>
              </div>
            ))}
          </dl>

          {(docs || github) && (
            <div data-dllinks>
              {docs && (
                <a href={docs} target="_blank" rel="noopener" data-dlghost>
                  {t("dl_docs")} <span>↗</span>
                </a>
              )}
              {github && (
                <a href={github} target="_blank" rel="noopener" data-dlghost>
                  {t("dl_github")} <span>↗</span>
                </a>
              )}
            </div>
          )}
        </aside>

        <div data-dlcontent>
          <Gallery download={download} />

          {description?.trim() && (
            <section data-dlsection>
              <span data-dllabel>{t("dl_about_eyebrow")}</span>
              <h2>{t("dl_about")}</h2>
              <RichText text={description} />
            </section>
          )}

          <section data-dlsection>
            <span data-dllabel>{t("dl_history_eyebrow")}</span>
            <h2>{t("dl_history")}</h2>
            <ol data-dlhistory>
              {versions.map((v) => (
                <li key={v.id} data-current={v.isCurrent || undefined}>
                  <Reveal>
                    <div data-dlvhead>
                      <h3 dir="ltr">{versionLabel(v.version)}</h3>
                      <time dateTime={v.releasedAt} data-dllabel>{formatDate(v.releasedAt, lang)}</time>
                      {v.isCurrent && <span data-dlpill data-dllabel>{t("dl_current")}</span>}
                      {!v.isCurrent && v.files.length === 1 && (
                        <DownloadButton
                          fileId={v.files[0].id}
                          variant="text"
                          ariaLabel={`${t("dl_download")} ${versionLabel(v.version)}`}
                        >
                          <DownloadGlyph /> {t("dl_download")}
                        </DownloadButton>
                      )}
                    </div>
                    {v.changelog && <RichText text={v.changelog} />}
                    {!v.isCurrent && v.files.length > 1 && (
                      <ul data-dlfiles>
                        {v.files.map((file) => (
                          <FileRow key={file.id} file={file} />
                        ))}
                      </ul>
                    )}
                  </Reveal>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      {primary && currentVersion && (
        <div data-dlbar data-show={mainAway || undefined}>
          <span data-dlbartext>
            <strong data-own>{inLang(download.title, lang)}</strong>
            <span dir="ltr">
              {versionLabel(currentVersion.version)}{"\u00a0· "}
              {formatBytes(primary.sizeBytes)}
            </span>
          </span>
          <DownloadButton fileId={primary.id} variant="solid">
            <DownloadGlyph /> {t("dl_download")}
          </DownloadButton>
        </div>
      )}
    </section>
  );
}
