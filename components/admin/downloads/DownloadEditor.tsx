"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Icon } from "@/components/admin/icons";
import { ActionBar } from "@/components/admin/ui/ActionBar";
import { StateBadge } from "@/components/admin/ui/StateBadge";
import { Breadcrumb } from "@/components/admin/shell/Breadcrumb";
import {
  Button,
  Dialog,
  EditorLayout,
  ErrorNote,
  Field,
  Input,
  PageHeader,
  Panel,
  SectionLabel,
  Select,
  Switch,
  TagInput,
  Textarea,
  UploadField,
  useConfirm,
  useSessionUploads,
  useToast,
  useUnsavedChangesGuard,
} from "@/components/admin/ui";
import { FileTypePoster } from "@/components/downloads/FileTypePoster";
import { api, isApiError, type ApiError } from "@/lib/admin/api";
import type { AssetDTO, CategoryDTO, DownloadDetailDTO } from "@/lib/content/types";
import { errorMessage, warmDownloadPage } from "./common";
import { derivedTypeLabel, publishBlockers, sameForm, toForm, toPatch, urlError, type DetailsForm } from "./model";
import type { Mutate } from "./mutate";
import { ScreenshotsPanel } from "./ScreenshotsPanel";
import { VersionsPanel } from "./VersionsPanel";

const NEW_CATEGORY = "__new";

export function DownloadEditor({ initial, categories: initialCategories }: { initial: DownloadDetailDTO; categories: CategoryDTO[] }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const uploads = useSessionUploads();
  const [download, setDownload] = useState(initial);
  const [saved, setSaved] = useState(() => toForm(initial));
  const [form, setForm] = useState(saved);
  const [cover, setCover] = useState<AssetDTO | null>(initial.cover);
  const [coverBusy, setCoverBusy] = useState(false);
  const [categories, setCategories] = useState(initialCategories);
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string>();
  const [busy, setBusy] = useState<"save" | "publish" | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const dirty = !sameForm(saved, form);
  useUnsavedChangesGuard(dirty, { onDiscard: () => uploads.discardAll() });

  const set = <K extends keyof DetailsForm>(key: K, value: DetailsForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const fieldError = (key: string) => error?.fields?.[key]?.[0];
  const docsError = urlError(form.docsUrl) ?? fieldError("docsUrl");
  const githubError = urlError(form.githubUrl) ?? fieldError("githubUrl");

  /** After any change: keep the next visitor's page and the lists behind this one fresh. */
  const adopt = (next: DownloadDetailDTO) => {
    setDownload(next);
    if (next.status === "published") warmDownloadPage(next.slug);
    router.refresh();
  };

  const mutate: Mutate = async (method, path, body, done, fieldMessage) => {
    try {
      const result =
        method === "delete"
          ? await api.delete<{ download: DownloadDetailDTO }>(path)
          : await api[method]<{ download: DownloadDetailDTO }>(path, body);
      adopt(result.download);
      if (done) toast.success(done);
      return true;
    } catch (cause) {
      toast.error("Could not save", (fieldMessage && fieldMessage(cause)) || errorMessage(cause));
      return false;
    }
  };

  const save = async (status?: "published" | "draft") => {
    if (urlError(form.docsUrl)) return toast.error("Check the links", "The Docs address is not a web address.");
    if (urlError(form.githubUrl)) return toast.error("Check the links", "The GitHub address is not a web address.");
    setBusy(status ? "publish" : "save");
    setError(null);
    const sent = form;
    try {
      const { download: next } = await api.patch<{ download: DownloadDetailDTO }>(`/api/admin/downloads/${download.id}`, {
        ...toPatch(saved, sent),
        ...(status ? { status } : {}),
      });
      if (sent.coverId) uploads.release(sent.coverId);
      const fresh = toForm(next);
      setSaved(fresh);
      // Anything typed while the request was out stays, and stays unsaved.
      setForm((now) => (sameForm(now, sent) ? fresh : now));
      if (sameForm(form, sent)) setCover(next.cover);
      adopt(next);
      toast.success(status === "published" ? "Published" : status === "draft" ? "Unpublished" : "Saved", next.title);
    } catch (cause) {
      if (isApiError(cause)) setError(cause);
      toast.error(status === "published" ? "Not published" : "Could not save", errorMessage(cause));
    }
    setBusy(null);
  };

  const createCategory = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const { category } = await api.post<{ category: CategoryDTO }>("/api/admin/categories", { scope: "download", name: newCategory });
      setCategories((list) => [...list, category]);
      set("categoryId", category.id);
      setNewCategory(null);
      router.refresh();
    } catch (cause) {
      setCategoryError((isApiError(cause) && cause.fields?.name?.[0]) || errorMessage(cause));
    }
  };

  const remove = async () => {
    if (
      !(await confirm({
        title: "Delete this download?",
        body: `“${download.title}” and its page go away, and every version’s files, the cover and the screenshots are deleted from storage. This cannot be undone.`,
        confirmLabel: "Delete",
        tone: "danger",
      }))
    )
      return;
    try {
      await api.delete(`/api/admin/downloads/${download.id}`);
      uploads.discardAll();
      toast.success("Deleted", download.title);
      router.push("/admin/downloads");
      router.refresh();
    } catch (cause) {
      toast.error("Could not delete", errorMessage(cause));
    }
  };

  const published = download.status === "published";
  const blockers = publishBlockers(download);
  const refused = error?.code === "not_publishable" ? ((error.details.details as { reasons?: string[] } | undefined)?.reasons ?? error.details.reasons) : undefined;
  const category = categories.find((c) => c.id === download.categoryId);
  // In the side panel on a wide screen, in the fixed bar below that.
  const actions = (size: "lg" | "md") => {
    const saveButton = (
      <Button key="save" size={size} variant={size === "md" && !published ? "secondary" : undefined} onClick={() => save()} loading={busy === "save"} disabled={!dirty || coverBusy || busy !== null}>
        Save changes
      </Button>
    );
    const publishButton = (
      <Button
        key="publish"
        size={size === "lg" ? undefined : size}
        variant={size === "md" && !published ? undefined : "secondary"}
        onClick={() => save(published ? "draft" : "published")}
        loading={busy === "publish"}
        disabled={busy !== null || coverBusy || (!published && blockers.length > 0)}
      >
        {published ? "Unpublish" : "Publish"}
      </Button>
    );
    // The bar ends with the main action, as in the cut editor: Save once live, Publish on a draft.
    // The side panel always stacks Save first.
    return size === "md" && published ? [publishButton, saveButton] : [saveButton, publishButton];
  };
  return (
    <>
      <Breadcrumb label={download.title} />
      <PageHeader
        actions={<StateBadge state={download.publicState} />}
        number="03"
        eyebrow="Downloads · Edit item"
        title={download.title}
        back={{ href: "/admin/downloads", label: "All downloads" }}
        description={[
          category?.name ?? "No category",
          download.fileTypeLabel ?? derivedTypeLabel(download),
          `${download.downloadCount.toLocaleString("en-GB")} download${download.downloadCount === 1 ? "" : "s"}`,
        ].join(" · ")}
      />

      <EditorLayout
        bar={
          <ActionBar state={<StateBadge state={download.publicState} />} note={!published && blockers.length > 0 ? "Not ready to publish" : dirty ? "Unsaved changes" : undefined}>
            {actions("md")}
          </ActionBar>
        }
        side={
          <>
            <Panel className="!gap-4 !p-5 sm:!p-6 max-xl:order-last">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono">Publish</span>
                <span data-state={download.publicState} className="inline-flex">
                  <StateBadge state={download.publicState} />
                </span>
              </div>
              {download.publicState === "live" && (
                <a href={`/downloads/${download.slug}`} target="_blank" rel="noopener noreferrer" className="flex min-h-11 flex-col justify-center gap-1">
                  <span className="flex items-center gap-2 text-[14px] font-semibold">
                    View page <Icon name="external" size={14} />
                  </span>
                  <span className="break-all font-mono text-[11px] text-teal">/downloads/{download.slug}</span>
                </a>
              )}
              {download.publicState !== "no_files" && (
                <p className="m-0 text-[13px] leading-relaxed text-body">
                  {download.publicState === "live" ? (
                    "This download is live. Saved changes go straight to the site."
                  ) : download.publicState === "hidden_category" ? (
                    <>
                      Published, but hidden: its category is switched off.{" "}
                      <Link href="/admin/categories" className="!text-orange-light underline underline-offset-4">
                        Open Categories
                      </Link>
                    </>
                  ) : (
                    "Only you can see this download until you publish it."
                  )}
                </p>
              )}
              {download.publicState === "no_files" && (
                <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-body">
                  <p className="m-0">Published, but visitors cannot see it: the current version has no file.</p>
                  <Button size="sm" variant="secondary" icon="plus" href="#files">
                    Add a file
                  </Button>
                </div>
              )}
              {!published && blockers.length > 0 && (
                <div data-blockers="" className="rounded-2xl bg-gradient-to-r from-orange/[.14] to-white/[.02] px-4 py-3 text-[13px] leading-relaxed text-body">
                  <strong className="font-semibold text-ink">Before you can publish:</strong> {blockers.join(" ")}{" "}
                  <a href="#files" className="!text-orange-light underline">
                    Go to files
                  </a>
                </div>
              )}
              <p aria-live="polite" className="m-0 min-h-5 text-[12.5px] text-[#FFC15C]">
                {dirty ? "Unsaved changes" : ""}
              </p>
              <div className="flex flex-col gap-4 max-xl:hidden">{actions("lg")}</div>
              {error && !error.fields && <ErrorNote error={Array.isArray(refused) ? { message: refused.join(" ") } : error} />}
              {error?.fields && <p role="alert" className="m-0 text-[13px] text-danger">Some fields need attention.</p>}
            </Panel>

            <SectionLabel>Cover</SectionLabel>
            <div className="flex flex-col gap-3">
              {!cover?.url && !coverBusy && (
                <div data-poster="" className="overflow-hidden rounded-2xl">
                  <FileTypePoster label={form.fileTypeLabel.trim() || derivedTypeLabel(download)} seed={download.slug} />
                </div>
              )}
              <UploadField
                label="Picture on the card"
                purpose="cover"
                value={cover}
                onChange={(asset) => {
                  setCover(asset);
                  set("coverId", asset?.id ?? "");
                }}
                uploads={uploads}
                onBusyChange={setCoverBusy}
                error={fieldError("coverAssetId")}
                hint="Without a cover the site draws a poster from the file type."
              />
            </div>

            <Panel className="!gap-5 !p-5 sm:!p-6">
              <Field label="Category" error={fieldError("categoryId")}>
                <Select
                  value={form.categoryId}
                  onChange={(e) => {
                    if (e.target.value === NEW_CATEGORY) {
                      setCategoryError(undefined);
                      setNewCategory("");
                    } else set("categoryId", e.target.value);
                  }}
                  options={[
                    { value: "", label: "No category" },
                    ...categories.map((c) => ({ value: c.id, label: c.isVisible ? c.name : `${c.name} (hidden)` })),
                    { value: NEW_CATEGORY, label: "New category…" },
                  ]}
                />
              </Field>
              <div className="border-t border-white/[.07] pt-4">
                <Switch checked={form.isFeatured} onChange={(v) => set("isFeatured", v)} label="Featured" description="Wide card at the top of Downloads, and first in line for the home page" />
              </div>
              <div className="flex flex-col gap-4 border-t border-white/[.07] pt-4">
                <span className="font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono">Links · optional</span>
                <Field label="Docs" error={docsError}>
                  <Input type="url" inputMode="url" value={form.docsUrl} onChange={(e) => set("docsUrl", e.target.value)} placeholder="https://" />
                </Field>
                <Field label="GitHub" error={githubError}>
                  <Input type="url" inputMode="url" value={form.githubUrl} onChange={(e) => set("githubUrl", e.target.value)} placeholder="https://github.com/" />
                </Field>
              </div>
              <details className="border-t border-white/[.07] pt-2" open={Boolean(fieldError("slug")) || undefined}>
                <summary className="flex min-h-11 cursor-pointer items-center font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono">Advanced</summary>
                <Field label="Page address" error={fieldError("slug") ?? (error?.code === "slug_taken" ? error.message : undefined)} hint={`/downloads/${form.slug || download.slug}`}>
                  <Input value={form.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} maxLength={80} spellCheck={false} />
                </Field>
              </details>
            </Panel>
          </>
        }
        footer={
          <>
            <span>Removes the page and every version’s files from storage.</span>
            <Button variant="danger" icon="trash" onClick={remove}>
              Delete this download
            </Button>
          </>
        }
      >
        <Panel eyebrow="The listing" title="Details">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Field label="Title" required error={fieldError("title")}>
              <Input value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={140} />
            </Field>
            <Field label="File type" error={fieldError("fileTypeLabel")} hint={form.fileTypeLabel ? undefined : "Empty: taken from the main file"}>
              <Input value={form.fileTypeLabel} onChange={(e) => set("fileTypeLabel", e.target.value)} maxLength={24} placeholder={derivedTypeLabel(download)} />
            </Field>
          </div>
          <Field label="Short summary · shown on the card" error={fieldError("summary")}>
            <Textarea value={form.summary} onChange={(e) => set("summary", e.target.value)} maxLength={280} rows={2} />
          </Field>
          <Field label="Description" error={fieldError("description")}>
            <Textarea value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={20_000} rows={4} />
          </Field>
          <Field label="Tags" group error={fieldError("tags")}>
            <TagInput value={form.tags} onChange={(tags) => set("tags", tags)} maxTags={12} maxLength={32} />
          </Field>
        </Panel>

        <VersionsPanel download={download} uploads={uploads} mutate={mutate} onDownload={adopt} />
        <ScreenshotsPanel download={download} uploads={uploads} mutate={mutate} />
      </EditorLayout>

      <Dialog open={newCategory !== null} onClose={() => setNewCategory(null)} size="sm" title="New category">
        <form onSubmit={createCategory} noValidate className="flex flex-col gap-4">
          <Field label="Name" required error={categoryError}>
            <Input value={newCategory ?? ""} onChange={(e) => setNewCategory(e.target.value)} maxLength={60} data-autofocus="" />
          </Field>
          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setNewCategory(null)}>
              Cancel
            </Button>
            <Button type="submit">Create</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
