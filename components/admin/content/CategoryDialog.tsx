"use client";

// Create or edit a category. The editor uses it for "New category…" too.

import { useEffect, useState, type FormEvent } from "react";
import { Button, Dialog, ErrorNote, Field, Input, Textarea } from "@/components/admin/ui";
import { api, isApiError, type ApiError } from "@/lib/admin/api";
import type { CategoryDTO, CategoryScope } from "@/lib/content/types";

export function CategoryDialog({
  open,
  scope,
  category,
  onClose,
  onSaved,
}: {
  open: boolean;
  scope: CategoryScope;
  /** Absent for a new one. */
  category?: CategoryDTO | null;
  onClose: () => void;
  onSaved: (category: CategoryDTO) => void;
}) {
  const [form, setForm] = useState({ name: "", nameAr: "", description: "", slug: "" });
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({ name: category?.name ?? "", nameAr: category?.nameAr ?? "", description: category?.description ?? "", slug: category?.slug ?? "" });
    setError(null);
  }, [open, category]);

  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const { category: saved } = category
        ? await api.patch<{ category: CategoryDTO }>(`/api/admin/categories/${category.id}`, form)
        : await api.post<{ category: CategoryDTO }>("/api/admin/categories", { ...form, scope });
      onSaved(saved);
    } catch (failure) {
      if (!isApiError(failure)) throw failure;
      setError(failure);
    }
    setSaving(false);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={category ? "Edit category" : "New category"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={saving} disabled={!form.name.trim()}>
            {category ? "Save category" : "Create category"}
          </Button>
        </>
      }
    >
      <form onSubmit={save} className="flex flex-col gap-4">
        {error && !error.fields && <ErrorNote error={error} />}
        <Field label="Name" required error={error?.fields?.name?.[0]}>
          <Input value={form.name} onChange={set("name")} maxLength={60} data-autofocus="" />
        </Field>
        <Field label="Arabic name" hint="Optional. The English name is used when empty." error={error?.fields?.nameAr?.[0]}>
          <Input value={form.nameAr} onChange={set("nameAr")} maxLength={60} dir="rtl" lang="ar" />
        </Field>
        <Field label="Description" error={error?.fields?.description?.[0]}>
          <Textarea value={form.description} onChange={set("description")} maxLength={500} />
        </Field>
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-[13px] text-muted">Advanced</summary>
          <Field label="Slug" hint="Lowercase letters, numbers and hyphens. Leave empty to make one from the name." error={error?.fields?.slug?.[0] ?? (error?.code === "slug_taken" ? error.message : undefined)}>
            <Input value={form.slug} onChange={set("slug")} />
          </Field>
        </details>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
