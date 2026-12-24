"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  EditorLayout,
  ErrorNote,
  Field,
  Input,
  Notice,
  PageHeader,
  Panel,
  SegmentedControl,
  Select,
  SwatchPicker,
  Switch,
  TagInput,
  Textarea,
  UploadField,
  useConfirm,
  useSessionUploads,
  useToast,
  useUnsavedChangesGuard,
} from "@/components/admin/ui";
import { StateBadge } from "@/components/admin/ui/StateBadge";
import { ActionBar } from "@/components/admin/ui/ActionBar";
import { Breadcrumb } from "@/components/admin/shell/Breadcrumb";
import { api, isApiError, type ApiError } from "@/lib/admin/api";
import type { AssetDTO } from "@/lib/admin/upload";
import type { CategoryDTO, MediaType, PortfolioItemDTO } from "@/lib/content/types";
import { SITE_URL } from "@/lib/site";
import { CategoryDialog } from "./CategoryDialog";
import { deletionNote, errorMessage } from "./cut-actions";
import { changesFrom, draftFrom, mediaOf, missingToPublish, payloadOf, type CutDraft } from "./draft";
import { PreviewPicker } from "./PreviewPicker";

// The real site card brings the site's animation code with it; the form should not wait for that.
const CutPreview = dynamic(() => import("./CutPreview").then((m) => m.CutPreview), { ssr: false });

const TYPES = [
  { value: "video" as const, label: "Video", icon: "videos" as const },
  { value: "image" as const, label: "Image", icon: "images" as const },
  { value: "link" as const, label: "Link", icon: "external" as const },
];
const NEW_CATEGORY = "__new";

export function CutEditor({
  item: initial,
  categories: initialCategories,
  position,
  total,
  onSite,
}: {
  item: PortfolioItemDTO | null;
  categories: CategoryDTO[];
  position: number | null;
  total: number;
  /** The number the public card carries. */
  onSite: { position: number; total: number };
}) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const uploads = useSessionUploads();
  const [item, setItem] = useState(initial);
  const [draft, setDraft] = useState(() => draftFrom(initial));
  const [categories, setCategories] = useState(initialCategories);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState<"draft" | "published" | null>(null);
  const [busy, setBusy] = useState({ media: false, cover: false });
  const [pendingCover, setPendingCover] = useState<File | null>(null);
  const [newCategory, setNewCategory] = useState(false);
  const [gone, setGone] = useState(false);
  const localVideo = useRef<File | null>(null);
  const chosen = useRef<File | null>(null);

  const set = (change: Partial<CutDraft>) => setDraft((current) => ({ ...current, ...change }));
  const published = item?.status === "published";
  const state = item?.publicState ?? "draft";
  const changed = Object.keys(changesFrom(draft, item)).length > 0;
  const dirty = !gone && changed;
  const uploading = busy.media || busy.cover;
  const missing = missingToPublish(draft);
  const media = mediaOf(draft);
  const replacesFile = item?.media && draft.mediaType !== item.mediaType;

  useUnsavedChangesGuard(dirty || uploading, { onDiscard: () => uploads.discardAll() });
  // Back button, reload and tab close never reach the guard's "Leave".
  useEffect(() => {
    const discard = () => uploads.discardAll();
    window.addEventListener("pagehide", discard);
    return () => {
      window.removeEventListener("pagehide", discard);
      discard();
    };
  }, [uploads]);

  const setMediaBusy = (value: boolean) => setBusy((b) => ({ ...b, media: value }));
  const setCoverBusy = (value: boolean) => setBusy((b) => ({ ...b, cover: value }));

  const chooseType = (mediaType: MediaType) => {
    if (mediaType === draft.mediaType) return;
    setMediaBusy(false);
    set({ mediaType });
  };

  const setFile = (type: "video" | "image", asset: AssetDTO | null) => {
    const file = chosen.current;
    localVideo.current = type === "video" && asset && file?.name === asset.originalName && file.size === asset.sizeBytes ? file : null;
    setDraft((current) => ({ ...current, files: { ...current.files, [type]: asset } }));
  };

  const pickCover = (asset: AssetDTO) => {
    uploads.track(asset);
    if (draft.cover) uploads.discard(draft.cover.id);
    set({ cover: asset });
  };

  const removeCover = () => {
    if (draft.cover) uploads.discard(draft.cover.id);
    set({ cover: null });
  };

  const save = async (status: "draft" | "published") => {
    if (saving || uploading) return;
    setFailure(null);
    // Validation is the server's: its schema must not be bundled for the browser (it probes
    // `new Function`, which the dashboard's content security policy refuses). Field errors come
    // back in the same shape and are shown below.
    const payload = item ? changesFrom(draft, item) : payloadOf(draft);
    setErrors({});
    setSaving(status);
    try {
      const body = { ...payload, ...(status !== item?.status ? { status } : {}) };
      const { item: saved } = item
        ? await api.patch<{ item: PortfolioItemDTO }>(`/api/admin/portfolio/${item.id}`, body)
        : await api.post<{ item: PortfolioItemDTO }>("/api/admin/portfolio", body);
      if (saved.media) uploads.release(saved.media.id);
      if (saved.cover) uploads.release(saved.cover.id);
      uploads.discardAll();
      setItem(saved);
      setDraft(draftFrom(saved));
      toast.success(
        status === "published" ? (published ? "Changes saved" : "Published") : published ? "Unpublished" : "Draft saved",
        saved.title,
      );
      if (!item) router.replace(`/admin/portfolio/${saved.id}`);
      router.refresh();
    } catch (error) {
      if (isApiError(error)) {
        setFailure(error);
        setErrors(error.fields ?? {});
      }
      toast.error("Could not save", errorMessage(error));
    }
    setSaving(null);
  };

  const remove = async () => {
    if (!item) return;
    const yes = await confirm({ title: `Delete “${item.title}”?`, body: deletionNote(item), confirmLabel: "Delete", tone: "danger" });
    if (!yes) return;
    try {
      await api.delete(`/api/admin/portfolio/${item.id}`);
      setGone(true);
      uploads.discardAll();
      toast.success("Cut deleted", item.title);
      router.push("/admin/portfolio");
      router.refresh();
    } catch (error) {
      toast.error("Could not delete the cut", errorMessage(error));
    }
  };

  const reasons = Array.isArray(failure?.details.reasons) ? (failure.details.reasons as string[]) : [];
  const blocked = missing.length > 0;

  // In the side panel on a wide screen, in the fixed bar below that.
  const actions = published ? (
    <>
      <Button variant="secondary" onClick={() => void save("draft")} loading={saving === "draft"} disabled={uploading || Boolean(saving)}>
        Unpublish
      </Button>
      <Button onClick={() => void save("published")} loading={saving === "published"} disabled={!dirty || blocked || uploading || Boolean(saving)}>
        Save changes
      </Button>
    </>
  ) : (
    <>
      <Button variant="secondary" onClick={() => void save("draft")} loading={saving === "draft"} disabled={uploading || Boolean(saving) || Boolean(item && !dirty)}>
        Save draft
      </Button>
      <Button onClick={() => void save("published")} loading={saving === "published"} disabled={blocked || uploading || Boolean(saving)}>
        Publish
      </Button>
    </>
  );

  return (
    <>
      <Breadcrumb label={item?.title ?? "New cut"} />
      <PageHeader
        number="02"
        eyebrow={
          <>
            Content · {item ? "Edit cut" : "New cut"}
            {position ? ` · ${String(position).padStart(2, "0")} / ${String(total).padStart(2, "0")}` : ""}
          </>
        }
        title={draft.title.trim() || "New cut"}
        description={draft.metaLine || undefined}
        back={{ href: "/admin/portfolio", label: "All cuts" }}
        actions={
          <span className="flex items-center gap-3 text-[13.5px] text-muted">
            <StateBadge state={state} />
            <span aria-live="polite">{dirty ? "Unsaved changes" : ""}</span>
          </span>
        }
      />

      <EditorLayout
        bar={
          <ActionBar state={<StateBadge state={state} />} note={blocked ? "Not ready to publish" : dirty ? "Unsaved changes" : undefined}>
            {actions}
          </ActionBar>
        }
        side={
          <>
            <Panel eyebrow="Publish" actions={<StateBadge state={state} />} className="!gap-4 !p-6 max-xl:order-last">
              <p className="m-0 text-[14px] leading-relaxed text-body">
                {state === "live" ? (
                  "This cut is live. Saved changes go straight to the site."
                ) : state === "hidden_category" ? (
                  <>
                    Published, but hidden: its category is switched off.{" "}
                    <Link href="/admin/categories" className="!text-orange-light underline underline-offset-4">
                      Open Categories
                    </Link>
                  </>
                ) : (
                  "Only you can see this cut until you publish it."
                )}
              </p>
              {blocked && (
                <ul className="m-0 flex list-none flex-col gap-1.5 rounded-2xl bg-orange/[.08] p-3.5 text-[13px] text-orange-light" aria-label="Missing before publishing">
                  {missing.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              )}
              {reasons.length > 0 && <ErrorNote error={{ message: reasons.join(" ") }} />}
              <div className="flex flex-wrap gap-2.5 max-xl:hidden [&>button]:flex-1">{actions}</div>
              {uploading && <p className="m-0 text-[13px] text-mono">Saving waits for the upload to finish.</p>}
            </Panel>

            {/* The card arrives after the page (ssr: false): hold its height in the side column, so
                the settings under it do not drop. */}
            <div className={draft.isFeatured ? "xl:min-h-[197px]" : "xl:min-h-[271px]"}>
              <CutPreview
                draft={draft}
                pending={pendingCover ?? (busy.media && draft.mediaType === "image" && !draft.cover ? chosen.current : null)}
                position={onSite.position}
                total={onSite.total}
              />
            </div>

            <Panel className="!gap-5 !p-6">
              <Field label="Category" error={errors.categoryId?.[0]}>
                <Select
                  value={draft.categoryId ?? ""}
                  onChange={(e) => (e.target.value === NEW_CATEGORY ? setNewCategory(true) : set({ categoryId: e.target.value || null }))}
                  options={[
                    { value: "", label: "No category" },
                    ...categories.map((c) => ({ value: c.id, label: c.isVisible ? c.name : `${c.name} (hidden)` })),
                    { value: NEW_CATEGORY, label: "New category…" },
                  ]}
                />
              </Field>
              <div className="border-t border-white/[.07] pt-4">
                <Switch checked={draft.isFeatured} onChange={(isFeatured) => set({ isFeatured })} label="Featured" description="Show first, full width" />
              </div>
              <div className="border-t border-white/[.07] pt-4">
                <SwatchPicker value={draft.palette} onChange={(palette) => set({ palette })} />
              </div>
            </Panel>
          </>
        }
        footer={
          item ? (
            <>
              <span>{deletionNote(item).replace(" This cannot be undone.", "")}</span>
              <Button variant="danger" icon="trash" onClick={remove}>
                Delete this cut
              </Button>
            </>
          ) : undefined
        }
      >
        <Panel
          eyebrow="Step 1 · Media"
          title="The cut"
          actions={<SegmentedControl label="Type of cut" value={draft.mediaType} onChange={chooseType} options={TYPES} />}
        >
          {replacesFile && (
            <Notice tone="amber" icon="alert">
              Saving removes the {item.mediaType} file this cut has now.
            </Notice>
          )}
          {draft.mediaType !== "link" && (
            <div
              // The preview image below is the picture that matters; this one only confirms the file.
              className="[&_.aspect-video]:!w-[min(260px,100%)]"
              onChangeCapture={(event) => {
                const file = (event.target as HTMLInputElement).files?.[0];
                if (file) chosen.current = file;
              }}
              onDropCapture={(event) => {
                chosen.current = event.dataTransfer.files[0] ?? null;
              }}
            >
              <UploadField
                key={draft.mediaType}
                label={draft.mediaType === "video" ? "Video file" : "Image file"}
                purpose={draft.mediaType === "video" ? "portfolio-video" : "portfolio-image"}
                value={media}
                onChange={(asset) => setFile(draft.mediaType as "video" | "image", asset)}
                uploads={uploads}
                onBusyChange={setMediaBusy}
                error={errors.mediaAssetId?.[0]}
              />
            </div>
          )}
          <Field
            label={draft.mediaType === "link" ? "Link" : "Watch link (optional)"}
            required={draft.mediaType === "link"}
            hint={draft.mediaType === "link" ? "Behance, YouTube, Vimeo or any page." : "Becomes the card's “Watch on Behance ↗” button."}
            error={errors.externalUrl?.[0]}
          >
            <Input type="url" inputMode="url" placeholder="https://" maxLength={2048} value={draft.externalUrl} onChange={(e) => set({ externalUrl: e.target.value })} />
          </Field>
        </Panel>

        <Panel
          eyebrow="Step 2 · What visitors see first"
          title="Preview image"
          accent={!draft.cover && !(draft.mediaType === "image" && media)}
          actions={<span className="rounded-full bg-orange/[.14] px-3.5 py-1.5 text-[12.5px] font-semibold text-orange-light">16:9 works best</span>}
        >
          <PreviewPicker
            title={draft.title}
            mediaType={draft.mediaType}
            palette={draft.palette}
            cover={draft.cover}
            media={media}
            localVideo={localVideo.current}
            onPicked={pickCover}
            onRemove={removeCover}
            onBusyChange={setCoverBusy}
            onPendingFile={setPendingCover}
            error={errors.coverAssetId?.[0]}
          />
        </Panel>

        <Panel eyebrow="Step 3 · Words" title="Details">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Title" required error={errors.title?.[0]}>
              <Input value={draft.title} maxLength={140} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            <Field label="Meta line" hint="The small line above the title, e.g. place · client." error={errors.metaLine?.[0]}>
              <Input value={draft.metaLine} maxLength={80} onChange={(e) => set({ metaLine: e.target.value })} />
            </Field>
          </div>
          <Field label="Badge" hint={draft.isFeatured ? "Optional. Replaces the word after “FEATURED ·”." : "Optional short chip, e.g. “100K+ VIEWS”."} error={errors.badge?.[0]}>
            <Input value={draft.badge} maxLength={24} onChange={(e) => set({ badge: e.target.value })} />
          </Field>
          <Field label="Tags" group hint="The first tags appear as chips on the card." error={errors.tags?.[0]}>
            <TagInput value={draft.tags} onChange={(tags) => set({ tags })} maxTags={12} maxLength={32} />
          </Field>
          <Field label="Description" hint="Plain text, shown in the player view." error={errors.description?.[0]}>
            <Textarea value={draft.description} maxLength={4000} rows={4} onChange={(e) => set({ description: e.target.value })} />
          </Field>
          <details open={Boolean(errors.slug) || failure?.code === "slug_taken"}>
            <summary className="flex min-h-11 cursor-pointer items-center text-[13px] text-muted">Advanced</summary>
            <Field label="Slug" hint={`Link to this cut: ${SITE_URL}/#cut=${draft.slug.trim() || "made-from-the-title"}`} error={errors.slug?.[0] ?? (failure?.code === "slug_taken" ? failure.message : undefined)}>
              <Input value={draft.slug} onChange={(e) => set({ slug: e.target.value })} />
            </Field>
          </details>
        </Panel>
      </EditorLayout>

      <CategoryDialog
        open={newCategory}
        scope="portfolio"
        onClose={() => setNewCategory(false)}
        onSaved={(category) => {
          setCategories((list) => [...list, category]);
          set({ categoryId: category.id });
          setNewCategory(false);
          toast.success("Category created", category.name);
        }}
      />
    </>
  );
}
