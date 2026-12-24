"use client";

// The picture on the home page's hero. It has its own address in the API, apart from the settings.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, ErrorNote, Notice, Panel, SegmentedControl, Skeleton, UploadField, useToast, type SessionUploads } from "@/components/admin/ui";
import { api, isApiError, type ApiError } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import { hasAlpha } from "@/lib/admin/image-alpha";
import { prepareForUpload, targetSize } from "@/lib/admin/image-prep";
import { UploadError } from "@/lib/admin/upload-core";
import { useResource } from "@/lib/admin/use-resource";
import type { HeroSettingsDTO } from "@/lib/content/types";
import { SaveBar } from "./common";
import { heroBody, heroChoice, heroForm, heroLook, heroPicture, heroWarnings, isTiny, lookFor, TINY_SIDE, type HeroForm } from "./hero-model";
import { HeroStage } from "./HeroStage";

const PATH = "/api/admin/site-media/hero";
type Answer = { hero: HeroSettingsDTO };

/** The file's size and whether it has see-through pixels; null when the browser cannot read it. */
async function readPicture(file: File) {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    const { width, height } = targetSize(size.width, size.height, 512);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context?.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return context ? { ...size, transparent: hasAlpha(context.getImageData(0, 0, width, height).data) } : null;
  } catch {
    return null;
  }
}

export interface HeroTabProps {
  onDirty: (dirty: boolean) => void;
  /** Held by the screen, which discards unsaved files when the owner leaves. */
  uploads: SessionUploads;
}

export function HeroTab(props: HeroTabProps) {
  const hero = useResource<Answer>(PATH);
  if (hero.data) return <HeroEditor {...props} initial={hero.data.hero} />;
  if (hero.error) return <ErrorNote error={hero.error} onRetry={hero.reload} />;
  return <HeroOutline />;
}

function HeroOutline() {
  return (
    <div role="status" className="ka-loading flex flex-col gap-6">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className="grid items-start gap-6 xl:grid-cols-2">
        <div className="ka-panel ka-load-card flex flex-col gap-5 p-5 sm:p-8">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-11 w-64 max-w-full !rounded-full" />
          <Skeleton className="h-44 w-full !rounded-[24px]" />
          <Skeleton className="h-11 w-52 !rounded-full" />
        </div>
        <Skeleton className="aspect-[4/5] w-full !rounded-[28px] sm:aspect-[16/10]" />
      </div>
    </div>
  );
}

function HeroEditor({ onDirty, uploads, initial }: HeroTabProps & { initial: HeroSettingsDTO }) {
  const router = useRouter();
  const toast = useToast();
  // The state it was saved as stays beside the value, as in the other tabs' `version`.
  const [{ saved, base }, setLoaded] = useState(() => ({ saved: heroForm(initial), base: initial.updatedAt }));
  const [form, setForm] = useState(saved);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  // A new key drops the upload field together with a file still on its way.
  const [field, setField] = useState(0);
  const dirty = uploading || JSON.stringify(heroChoice(form)) !== JSON.stringify(heroChoice(saved));
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  // What was read from the files chosen here: the latest one, then by the asset it became.
  const chosen = useRef<boolean | null>(null);
  const readings = useRef(new Map<string, boolean | null>());

  const save = async () => {
    setSaving(true);
    setFailure(null);
    const sent = form;
    try {
      const { hero } = await api.put<Answer>(PATH, heroBody(sent, base));
      if (hero.asset) uploads.release(hero.asset.id);
      const fresh = heroForm(hero);
      setLoaded({ saved: fresh, base: hero.updatedAt });
      setForm((now) => (now === sent ? fresh : now));
      toast.success("Saved", "The site shows it from the next visit.");
      router.refresh();
    } catch (cause) {
      if (isApiError(cause)) setFailure(cause);
      // A conflict has its own notice beside the bar, which a toast would only cover.
      if (!(isApiError(cause) && cause.code === "conflict")) toast.error("Not saved", isApiError(cause) ? cause.message : "Something went wrong.");
    }
    setSaving(false);
  };

  /** Drops what was uploaded and not saved, and shows `next`. */
  const reset = (next: HeroForm) => {
    void uploads.discardAll();
    setForm(next);
    setUploading(false);
    setField((n) => n + 1);
  };

  const discard = () => {
    reset(saved);
    // A conflict is not over until the latest has been loaded.
    setFailure((now) => (now?.code === "conflict" ? now : null));
  };

  const loadLatest = async () => {
    setLoading(true);
    try {
      const { hero } = await api.get<Answer>(PATH);
      const fresh = heroForm(hero);
      setLoaded({ saved: fresh, base: hero.updatedAt });
      reset(fresh);
      setFailure(null);
      router.refresh();
    } catch (cause) {
      toast.error("Could not load the latest", isApiError(cause) ? cause.message : "Something went wrong.");
    }
    setLoading(false);
  };

  const { visual, asset } = form;
  const style = heroLook(form);
  const idle = visual === "rings";
  const warnings = heroWarnings(form, asset ? readings.current.get(asset.id) : undefined);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel eyebrow="Home page" title="What the hero shows">
            <SegmentedControl
              label="What the hero shows"
              value={visual}
              onChange={(visual) => setForm((f) => ({ ...f, visual }))}
              options={[
                { value: "picture", label: "Your picture", icon: "images" },
                { value: "rings", label: "3D rings" },
              ]}
            />
          </Panel>
          <Panel
            eyebrow="Beside the headline"
            title="The picture"
            actions={idle && <span className="rounded-full bg-gradient-to-r from-white/[.1] to-teal/[.14] px-3 py-1 font-mono text-[11px] uppercase tracking-[.16em] text-body">Not in use</span>}
          >
            <div className={cx("flex min-w-0 flex-col gap-5 transition-opacity", idle && "opacity-60")}>
              {idle && <p className="m-0 text-[13.5px] text-body">The hero shows the 3D rings. Your picture is kept for when you switch back.</p>}
              {!asset && (
                <Notice tone="teal" icon="info" title={idle ? "You have no picture of your own yet" : "The built-in picture of you is in use"}>
                  {idle ? "The built-in one is shown when you switch back." : "Upload your own to replace it."}
                </Notice>
              )}
              {/* The whole figure in the small preview, not a crop of its middle. */}
              <div className="min-w-0 [&_img]:!object-contain">
                <UploadField
                  key={field}
                  label="Your own picture"
                  purpose="hero-picture"
                  value={asset}
                  uploads={uploads}
                  onBusyChange={setUploading}
                  error={failure?.fields?.assetId?.[0]}
                  prepare={async (file) => {
                    const read = await readPicture(file);
                    // Without its size the server would refuse it at Save, so say so now.
                    if (!read) throw new UploadError("invalid_file", "This browser cannot open that picture. Save it as a PNG or JPG and choose it again.", false);
                    if (isTiny(read)) {
                      throw new UploadError("invalid_file", `That picture is only ${read.width} × ${read.height} pixels, too small to be shown. Choose one at least ${TINY_SIDE} px on its longer side; 1600 px tall or more is best.`, false);
                    }
                    chosen.current = read.transparent;
                    return prepareForUpload(file, "hero-picture");
                  }}
                  onChange={(next) => {
                    if (next) readings.current.set(next.id, chosen.current);
                    setFailure(null);
                    setForm((f) => ({ ...f, asset: next, style: next ? lookFor(chosen.current, f.style) : "cutout" }));
                  }}
                  hint={
                    asset
                      ? "Removing it goes back to the built-in picture."
                      : "Best: a cut-out of you on a transparent background, PNG or WebP, at least 1600 px tall. An ordinary photo: from the chest up."
                  }
                />
              </div>
              <div className="flex min-w-0 flex-col gap-2.5">
                <span className="text-[13px] text-muted">The look</span>
                {asset ? (
                  <>
                    <SegmentedControl
                      label="The look"
                      value={style}
                      onChange={(style) => setForm((f) => ({ ...f, style }))}
                      options={[
                        { value: "cutout", label: "Cut-out" },
                        { value: "framed", label: "Framed" },
                      ]}
                    />
                    <p className="m-0 text-[12.5px] text-mono">
                      {style === "cutout" ? "For a picture with a transparent background: you stand free in the light." : "For an ordinary photo, best from the chest up: a soft-edged shape in the page’s colours."}
                    </p>
                  </>
                ) : (
                  <p className="m-0 text-[12.5px] text-mono">The choice of look is for your own picture. The built-in one is always a cut-out.</p>
                )}
                {/* One block however many there are, so that the panel does not fill with warnings. */}
                <div aria-live="polite" className={cx("text-[13px] leading-relaxed text-[#FFC15C]", !warnings.length && "sr-only")}>
                  {warnings.length > 1 ? (
                    <ul className="m-0 flex list-disc flex-col gap-1.5 pl-4">
                      {warnings.map((text) => (
                        <li key={text}>{text}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="m-0">{warnings[0]}</p>
                  )}
                </div>
              </div>
            </div>
          </Panel>
        </div>
        <div className="min-w-0 xl:sticky xl:top-6">
          <HeroStage visual={visual} picture={heroPicture(form)} />
        </div>
      </div>
      <SaveBar state={{ dirty, blocked: uploading, busy: saving, loading, save, discard, loadLatest, failure }} />
    </div>
  );
}
