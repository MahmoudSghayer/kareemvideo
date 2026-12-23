"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Dialog, EmptyState, ErrorNote, Field, IconButton, Input, PageHeader, SortableList, Switch, Textarea, useConfirm, useToast } from "@/components/admin/ui";
import { api, isApiError, type ApiError } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import type { ServiceDTO } from "@/lib/content/types";
import { errorMessage } from "./cut-actions";
import { applyOrder, plural } from "./model";

const BLANK = { title: "", description: "", titleAr: "", descriptionAr: "" };

function ServiceDialog({ service, onClose, onSaved }: { service: ServiceDTO | null; onClose: () => void; onSaved: (service: ServiceDTO) => void }) {
  const [form, setForm] = useState(() =>
    service ? { title: service.title, description: service.description, titleAr: service.titleAr ?? "", descriptionAr: service.descriptionAr ?? "" } : BLANK,
  );
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const ready = form.title.trim() && form.description.trim();

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving || !ready) return;
    setSaving(true);
    setError(null);
    try {
      const { service: saved } = service
        ? await api.patch<{ service: ServiceDTO }>(`/api/admin/services/${service.id}`, form)
        : await api.post<{ service: ServiceDTO }>("/api/admin/services", form);
      onSaved(saved);
    } catch (failure) {
      if (!isApiError(failure)) throw failure;
      setError(failure);
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={service ? "Edit service" : "New service"}
      description="Arabic is optional. Where it is empty, the site shows the English."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={saving} disabled={!ready}>
            {service ? "Save service" : "Add service"}
          </Button>
        </>
      }
    >
      <form onSubmit={save} className="flex flex-col gap-4">
        {error && !error.fields && <ErrorNote error={error} />}
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Title (English)" required error={error?.fields?.title?.[0]}>
            <Input value={form.title} onChange={set("title")} maxLength={140} data-autofocus="" />
          </Field>
          <Field label="Title (Arabic)" error={error?.fields?.titleAr?.[0]}>
            <Input value={form.titleAr} onChange={set("titleAr")} maxLength={140} dir="rtl" lang="ar" />
          </Field>
          <Field label="Description (English)" required error={error?.fields?.description?.[0]}>
            <Textarea value={form.description} onChange={set("description")} maxLength={4000} rows={5} />
          </Field>
          <Field label="Description (Arabic)" error={error?.fields?.descriptionAr?.[0]}>
            <Textarea value={form.descriptionAr} onChange={set("descriptionAr")} maxLength={4000} rows={5} dir="rtl" lang="ar" />
          </Field>
        </div>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

export function ServicesScreen({ services: initial }: { services: ServiceDTO[] }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [services, setServices] = useState(initial);
  useEffect(() => setServices(initial), [initial]);
  const [editing, setEditing] = useState<ServiceDTO | "new" | null>(null);
  const shown = services.filter((s) => s.isVisible).length;

  const reorder = async (ids: string[]) => {
    const previous = services;
    setServices((list) => applyOrder(list, ids));
    try {
      await api.post("/api/admin/services/reorder", { ids });
      router.refresh();
    } catch (error) {
      setServices(previous);
      throw error;
    }
  };

  const setVisible = async (service: ServiceDTO, isVisible: boolean) => {
    const apply = (value: boolean) => setServices((list) => list.map((s) => (s.id === service.id ? { ...s, isVisible: value } : s)));
    apply(isVisible);
    try {
      await api.patch(`/api/admin/services/${service.id}`, { isVisible });
      router.refresh();
      toast.success(isVisible ? "Shown on the site" : "Hidden from the site", service.title);
    } catch (error) {
      apply(!isVisible);
      toast.error("Could not save that", errorMessage(error));
    }
  };

  const remove = async (service: ServiceDTO) => {
    if (!(await confirm({ title: `Delete “${service.title}”?`, body: "It is removed from the site. This cannot be undone.", confirmLabel: "Delete", tone: "danger" }))) return;
    try {
      await api.delete(`/api/admin/services/${service.id}`);
      setServices((list) => list.filter((s) => s.id !== service.id));
      router.refresh();
      toast.success("Service deleted", service.title);
    } catch (error) {
      toast.error("Could not delete the service", errorMessage(error));
    }
  };

  return (
    <>
      <PageHeader
        number="05"
        eyebrow={
          <>
            <span className="max-lg:hidden">Content · </span>
            {plural(services.length, "service")} · {shown} on the site
          </>
        }
        title="Services"
        description="What you offer, in the order visitors read it. Drag to reorder."
        actions={
          <Button icon="plus" onClick={() => setEditing("new")} className="max-lg:!w-full">
            New service
          </Button>
        }
      />
      {services.length === 0 ? (
        <div className="ka-panel">
          <EmptyState icon="services" title="No services yet" line="Add the first thing you offer." action={<Button icon="plus" onClick={() => setEditing("new")}>New service</Button>} />
        </div>
      ) : (
        <SortableList
          items={services}
          getLabel={(s) => s.title}
          onReorder={reorder}
          className="flex flex-col gap-3"
          renderItem={(service, { handle, index }) => (
            <div className={cx("ka-panel relative flex gap-2 overflow-hidden p-4 pl-2 lg:gap-4 lg:p-5 lg:pl-3", !service.isVisible && "opacity-75")}>
              <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(45%_120%_at_0%_0%,rgba(255,106,44,.11),transparent_70%)]" />
              <span className="relative flex-none">{handle}</span>
              <span aria-hidden="true" className="ka-text-brand relative flex-none font-anton text-[40px] leading-none max-sm:hidden">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="relative flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <h2 className="m-0 break-words font-anton text-[24px] font-normal uppercase leading-none text-ink">{service.title}</h2>
                  {service.titleAr && (
                    <span dir="rtl" lang="ar" className="text-[15px] text-muted">
                      {service.titleAr}
                    </span>
                  )}
                </div>
                <p className="m-0 max-w-[70ch] whitespace-pre-line break-words text-[14px] leading-relaxed text-body">{service.description}</p>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[.07] pt-2">
                  <Switch checked={service.isVisible} onChange={(on) => void setVisible(service, on)} label={<span className="text-[13px] font-medium text-muted">Shown on site</span>} />
                  <span className="flex">
                    <IconButton icon="edit" label={`Edit ${service.title}`} onClick={() => setEditing(service)} />
                    <IconButton icon="trash" tone="danger" label={`Delete ${service.title}`} onClick={() => void remove(service)} />
                  </span>
                </div>
              </div>
            </div>
          )}
        />
      )}
      {editing !== null && (
        <ServiceDialog
          service={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setServices((list) => (list.some((s) => s.id === saved.id) ? list.map((s) => (s.id === saved.id ? saved : s)) : [...list, saved]));
            setEditing(null);
            router.refresh();
            toast.success("Service saved", saved.title);
          }}
        />
      )}
    </>
  );
}
