"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/admin/ui/Button";
import { ErrorNote } from "@/components/admin/ui/Feedback";
import { Field } from "@/components/admin/ui/Field";
import { Input, Select } from "@/components/admin/ui/Input";
import { Panel } from "@/components/admin/ui/Panel";
import { useToast } from "@/components/admin/ui/Toast";
import { api, isApiError, type ApiError } from "@/lib/admin/api";
import type { CategoryDTO, DownloadDetailDTO } from "@/lib/content/types";

export function NewDownloadForm({ categories }: { categories: CategoryDTO[] }) {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [error, setError] = useState<ApiError | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return setMissing(true);
    setBusy(true);
    setError(null);
    try {
      const { download } = await api.post<{ download: DownloadDetailDTO }>("/api/admin/downloads", {
        title,
        categoryId: categoryId || null,
      });
      toast.success("Draft created", download.title);
      router.push(`/admin/downloads/${download.id}`);
    } catch (cause) {
      setError(isApiError(cause) ? cause : null);
      setBusy(false);
    }
  };

  return (
    <Panel eyebrow="Step 1 of 2" title="Name it" accent className="max-w-[620px]">
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <Field label="Title" required error={error?.fields?.title?.[0] ?? (missing && !title.trim() ? "Give it a title." : undefined)}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} autoFocus placeholder="Cinematic LUT Pack Vol. 1" />
        </Field>
        <Field label="Category (optional)" error={error?.fields?.categoryId?.[0]}>
          <Select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            options={[{ value: "", label: "No category" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
          />
        </Field>
        {error && !error.fields && <ErrorNote error={error} />}
        <p className="m-0 text-[13.5px] text-muted">It starts as a draft. Next you add the files, a cover and screenshots, then publish.</p>
        <div className="flex flex-wrap gap-2.5">
          <Button type="submit" loading={busy} iconRight="arrowRight">
            Create draft
          </Button>
          <Button variant="ghost" href="/admin/downloads">
            Cancel
          </Button>
        </div>
      </form>
    </Panel>
  );
}
