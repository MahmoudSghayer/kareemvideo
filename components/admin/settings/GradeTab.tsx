"use client";

// The two pictures of the home page's before/after section. They have their own address in the API.
import { useState } from "react";
import { GradeFrame } from "@/components/GradeSlider";
import { ErrorNote, Notice, Panel, Skeleton, UploadField, type SessionUploads } from "@/components/admin/ui";
import { cx } from "@/lib/admin/cx";
import { useResource } from "@/lib/admin/use-resource";
import type { GradeSettingsDTO, PublicGrade } from "@/lib/content/types";
import { en, type I18nKey } from "@/lib/i18n";
import { SaveBar } from "./common";
import { gradeChoice, gradeForm, gradeNotice, gradePictures, gradeWarnings } from "./grade-model";
import { preparePicture, useSlotEditor } from "./slot-editor";

const PATH = "/api/admin/site-media/grade";
type Answer = { grade: GradeSettingsDTO };

const SLOTS = [
  { key: "before", label: "Before", hint: "The raw frame, on the left of the handle." },
  { key: "after", label: "After", hint: "The same frame graded, the same size as Before." },
] as const;

const words = (key: I18nKey) => en[key];

export interface GradeTabProps {
  onDirty: (dirty: boolean) => void;
  /** Held by the screen, which discards unsaved files when the owner leaves. */
  uploads: SessionUploads;
}

export function GradeTab(props: GradeTabProps) {
  const grade = useResource<Answer>(PATH);
  if (grade.data) return <GradeEditor {...props} initial={grade.data.grade} />;
  if (grade.error) return <ErrorNote error={grade.error} onRetry={grade.reload} />;
  return <GradeOutline />;
}

function GradeOutline() {
  return (
    <div role="status" className="ka-loading flex flex-col gap-6">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className="grid items-start gap-6 xl:grid-cols-2">
        <div className="ka-panel ka-load-card flex flex-col gap-5 p-5 sm:p-8">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-44 w-full !rounded-[24px]" />
          <Skeleton className="h-44 w-full !rounded-[24px]" />
        </div>
        <Skeleton className="aspect-[16/10] w-full !rounded-[20px]" />
      </div>
    </div>
  );
}

/** The working slider as the site draws it. Keyed by the pair, so that new files start afresh. */
function GradePreview({ pictures }: { pictures: PublicGrade | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className="m-0 flex flex-col gap-2.5">
      {/* The pictures and pills keep their sides whatever the page's direction. */}
      <div dir="ltr" onError={() => setFailed(true)} className={cx(failed && "[&_img]:invisible")}>
        <GradeFrame pictures={pictures} t={words} preview />
      </div>
      {failed && (
        <p role="status" className="m-0 text-[13px] text-[#FFC15C]">
          {pictures
            ? "One of your pictures could not be loaded. If reloading the page does not bring it back, Replace it (upload it again) or Remove it. Until then the home page shows the built-in pair."
            : "The built-in picture could not be loaded for this preview. Reload the page to try again."}
        </p>
      )}
      <figcaption className="font-mono text-[11px] uppercase tracking-[.2em] text-mono">
        {pictures ? "Preview · your pictures" : "Preview · the built-in pair"}
      </figcaption>
    </figure>
  );
}

function GradeEditor({ onDirty, uploads, initial }: GradeTabProps & { initial: GradeSettingsDTO }) {
  const { form, setForm, field, setBusy, failure, setFailure, bar } = useSlotEditor({
    path: PATH,
    read: (answer: Answer) => answer.grade,
    initial,
    toForm: gradeForm,
    choice: gradeChoice,
    assets: (form) => [form.before, form.after],
    onDirty,
    uploads,
  });

  const pictures = gradePictures(form);
  const notice = gradeNotice(form);
  const warnings = gradeWarnings(form);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Panel eyebrow="Home page" title="Same frame, two moods">
          <div className="flex min-w-0 flex-col gap-5">
            {notice && (
              <Notice tone="teal" icon="info" title={notice.title}>
                {notice.text}
              </Notice>
            )}
            {SLOTS.map(({ key, label, hint }) => (
              <UploadField
                key={`${key}-${field}`}
                label={label}
                purpose="grade-picture"
                value={form[key]}
                uploads={uploads}
                onBusyChange={(value) => setBusy(key, value)}
                error={failure?.fields?.[`${key}Id`]?.[0]}
                prepare={preparePicture("grade-picture")}
                onChange={(next) => {
                  setFailure(null);
                  setForm((f) => ({ ...f, [key]: next }));
                }}
                hint={hint}
              />
            ))}
            <div aria-live="polite" className={cx("flex flex-col gap-1.5 text-[13px] leading-relaxed text-[#FFC15C]", !warnings.length && "sr-only")}>
              {warnings.map((text) => (
                <p key={text} className="m-0">
                  {text}
                </p>
              ))}
            </div>
          </div>
        </Panel>
        <div className="min-w-0 xl:sticky xl:top-6">
          <GradePreview key={pictures ? `${pictures.before.url} ${pictures.after.url}` : "built-in"} pictures={pictures} />
        </div>
      </div>
      <SaveBar state={bar} />
    </div>
  );
}
