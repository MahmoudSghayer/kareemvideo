"use client";

// The picture in the home page's About section. It has its own address in the API.
import { useState } from "react";
import { AboutPortrait } from "@/components/about/AboutPortrait";
import { ErrorNote, Notice, Panel, Skeleton, UploadField, type SessionUploads } from "@/components/admin/ui";
import { cx } from "@/lib/admin/cx";
import { useResource } from "@/lib/admin/use-resource";
import type { AboutSettingsDTO, PublicPicture } from "@/lib/content/types";
import { SaveBar } from "./common";
import { preparePicture, useSlotEditor } from "./slot-editor";

const PATH = "/api/admin/site-media/about";
type Answer = { about: AboutSettingsDTO };

export interface AboutTabProps {
  onDirty: (dirty: boolean) => void;
  /** Held by the screen, which discards unsaved files when the owner leaves. */
  uploads: SessionUploads;
}

export function AboutTab(props: AboutTabProps) {
  const about = useResource<Answer>(PATH);
  if (about.data) return <AboutEditor {...props} initial={about.data.about} />;
  if (about.error) return <ErrorNote error={about.error} onRetry={about.reload} />;
  return <AboutOutline />;
}

function AboutOutline() {
  return (
    <div role="status" className="ka-loading flex flex-col gap-6">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className="grid items-start gap-6 xl:grid-cols-2">
        <div className="ka-panel ka-load-card flex flex-col gap-5 p-5 sm:p-8">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-44 w-full !rounded-[24px]" />
        </div>
        <Skeleton className="mx-auto aspect-[4/5] w-full max-w-[420px] !rounded-[20px]" />
      </div>
    </div>
  );
}

/** The frame as the home page draws it. Keyed by the file, so that a new one starts afresh. */
function AboutPreview({ picture }: { picture: PublicPicture | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className="mx-auto my-0 flex w-full max-w-[420px] flex-col gap-2.5">
      <div onError={() => setFailed(true)} className={cx(failed && "[&_img]:invisible")}>
        <AboutPortrait picture={picture} preview />
      </div>
      {failed && (
        <p role="status" className="m-0 text-[13px] text-[#FFC15C]">
          {picture
            ? "Your picture could not be loaded. If reloading the page does not bring it back, Replace it (upload it again) or Remove it. Until then the home page shows the built-in picture."
            : "The built-in picture could not be loaded for this preview. Reload the page to try again."}
        </p>
      )}
      <figcaption className="font-mono text-[11px] uppercase tracking-[.2em] text-mono">
        {picture ? "Preview · your picture" : "Preview · the built-in picture"}
      </figcaption>
    </figure>
  );
}

function AboutEditor({ onDirty, uploads, initial }: AboutTabProps & { initial: AboutSettingsDTO }) {
  const { form, setForm, field, setBusy, failure, setFailure, bar } = useSlotEditor({
    path: PATH,
    read: (answer: Answer) => answer.about,
    initial,
    toForm: ({ asset }) => ({ asset }),
    choice: ({ asset }) => ({ assetId: asset?.id ?? null }),
    assets: ({ asset }) => [asset],
    onDirty,
    uploads,
  });
  const { url, width, height } = form.asset ?? {};
  const picture = url && width && height ? { url, width, height } : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Panel eyebrow="About section" title="Your picture">
          <div className="flex min-w-0 flex-col gap-5">
            {!form.asset && (
              <Notice tone="teal" icon="info" title="The built-in picture of you is in use">
                Upload your own to replace it.
              </Notice>
            )}
            <UploadField
              key={field}
              label="Picture beside your story"
              purpose="about-picture"
              value={form.asset}
              uploads={uploads}
              onBusyChange={(value) => setBusy("asset", value)}
              error={failure?.fields?.assetId?.[0]}
              prepare={preparePicture("about-picture")}
              onChange={(asset) => {
                setFailure(null);
                setForm({ asset });
              }}
              hint={
                form.asset
                  ? "Removing it goes back to the built-in picture."
                  : "Best: an upright photo of you, from the chest up. It is cropped to the frame you see in the preview."
              }
            />
          </div>
        </Panel>
        <div className="min-w-0 xl:sticky xl:top-6">
          <AboutPreview key={picture?.url ?? "built-in"} picture={picture} />
        </div>
      </div>
      <SaveBar state={bar} />
    </div>
  );
}
