"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  ErrorNote,
  Field,
  IconButton,
  Input,
  PageHeader,
  SegmentedControl,
  SortableGrid,
  Switch,
  UploadField,
  useConfirm,
  useSessionUploads,
  useToast,
} from "@/components/admin/ui";
import { api, isApiError, type ApiError } from "@/lib/admin/api";
import { BrokenNote } from "@/components/admin/ui/Broken";
import type { AssetDTO } from "@/lib/admin/upload";
import { logoStyle } from "@/lib/content/logo-style";
import type { ClientDTO, LogoStyle } from "@/lib/content/types";
import { errorMessage } from "./cut-actions";
import { applyOrder, plural } from "./model";

const LOGO_STYLES: { value: LogoStyle; label: string }[] = [
  { value: "mono", label: "Match the other logos" },
  { value: "original", label: "Keep original colours" },
];

const WALL = "bg-[#08090C] bg-[radial-gradient(70%_60%_at_20%_0%,rgba(255,106,44,.12),transparent_60%),radial-gradient(60%_60%_at_90%_100%,rgba(51,207,214,.1),transparent_60%)]";

function Logo({ src, height, look, opacity = 0.7 }: { src: string | null; height: number; look: LogoStyle; opacity?: number }) {
  if (!src) return <span className="font-mono text-[11px] uppercase tracking-[.2em] text-faint">No logo</span>;
  return <img src={src} alt="" draggable={false} style={{ maxHeight: height, ...logoStyle(look, src, opacity) }} className="h-auto max-h-full w-auto max-w-[86%] object-contain" />;
}

function HeightSlider({ label, value, src, look, opacity, onChange }: { label: string; value: number; src: string | null; look: LogoStyle; opacity: number; onChange: (value: number) => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label className="flex justify-between text-[13px] text-muted">
        <span>{label}</span>
        <span className="font-mono text-orange-light">{value} px</span>
      </label>
      <input type="range" min={16} max={120} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} className="h-11 w-full accent-[#FF6A2C]" />
      <div className={`flex h-[136px] items-center justify-center overflow-hidden rounded-2xl ${WALL}`}>
        <Logo src={src} height={value} look={look} opacity={opacity} />
      </div>
    </div>
  );
}

function ClientDialog({ client, onClose, onSaved }: { client: ClientDTO | null; onClose: () => void; onSaved: (client: ClientDTO) => void }) {
  const uploads = useSessionUploads();
  const [logo, setLogo] = useState<AssetDTO | null>(client?.logo ?? null);
  const [form, setForm] = useState({
    name: client?.name ?? "",
    industry: client?.industry ?? "",
    url: client?.url ?? "",
    logoStyle: client?.logoStyle ?? ("mono" as LogoStyle),
    wallHeight: client?.wallHeight ?? 48,
    marqueeHeight: client?.marqueeHeight ?? 32,
    showInWall: client?.showInWall ?? true,
    showInMarquee: client?.showInMarquee ?? true,
  });
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (change: Partial<typeof form>) => setForm((current) => ({ ...current, ...change }));
  const src = logo?.url ?? client?.logoPath ?? null;

  useEffect(
    () => () => {
      void uploads.discardAll();
    },
    [uploads],
  );

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving || busy || !form.name.trim()) return;
    setSaving(true);
    setError(null);
    const body = { ...form, logoAssetId: logo?.id ?? null };
    try {
      const { client: saved } = client
        ? await api.patch<{ client: ClientDTO }>(`/api/admin/clients/${client.id}`, body)
        : await api.post<{ client: ClientDTO }>("/api/admin/clients", body);
      if (saved.logo) uploads.release(saved.logo.id);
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
      title={client ? "Edit client" : "New client"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={saving} disabled={!form.name.trim() || busy}>
            {client ? "Save client" : "Add client"}
          </Button>
        </>
      }
    >
      <form onSubmit={save} className="flex flex-col gap-4">
        {error && !error.fields && <ErrorNote error={error} />}
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Name" required error={error?.fields?.name?.[0]}>
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} maxLength={140} data-autofocus="" />
          </Field>
          <Field label="Industry" error={error?.fields?.industry?.[0]}>
            <Input value={form.industry} onChange={(e) => set({ industry: e.target.value })} maxLength={80} />
          </Field>
        </div>
        <Field label="Website" error={error?.fields?.url?.[0]}>
          <Input type="url" inputMode="url" placeholder="https://" value={form.url} onChange={(e) => set({ url: e.target.value })} maxLength={2048} />
        </Field>
        <UploadField
          label="Logo"
          purpose="client-logo"
          value={logo}
          onChange={setLogo}
          uploads={uploads}
          onBusyChange={setBusy}
          error={error?.fields?.logoAssetId?.[0]}
          hint={
            !logo && client?.logoPath
              ? "Using the built-in logo. Upload one to replace it."
              : client?.logoPath
                ? "Removing this goes back to the built-in logo."
                : "Use a logo on a transparent PNG or WebP."
          }
        />
        <div className="flex flex-col gap-2">
          <span className="text-[13px] text-muted">Logo colours</span>
          <SegmentedControl label="Logo colours" value={form.logoStyle} onChange={(logoStyle) => set({ logoStyle })} options={LOGO_STYLES} className="flex-wrap" />
          <p className="text-[12.5px] text-faint">Original colours suits logos that lose their meaning in one colour.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <HeightSlider label="Height in the logo wall" value={form.wallHeight} src={src} look={form.logoStyle} opacity={0.7} onChange={(wallHeight) => set({ wallHeight })} />
          <HeightSlider label="Height in the moving strip" value={form.marqueeHeight} src={src} look={form.logoStyle} opacity={0.46} onChange={(marqueeHeight) => set({ marqueeHeight })} />
        </div>
        <div className="grid gap-x-8 gap-y-2 md:grid-cols-2">
          <Switch checked={form.showInWall} onChange={(showInWall) => set({ showInWall })} label="Show in the logo wall" />
          <Switch checked={form.showInMarquee} onChange={(showInMarquee) => set({ showInMarquee })} label="Show in the moving strip" />
        </div>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

export function ClientsScreen({ clients: initial }: { clients: ClientDTO[] }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [clients, setClients] = useState(initial);
  useEffect(() => setClients(initial), [initial]);
  const [editing, setEditing] = useState<ClientDTO | "new" | null>(null);

  const reorder = async (ids: string[]) => {
    const previous = clients;
    setClients((list) => applyOrder(list, ids));
    try {
      await api.post("/api/admin/clients/reorder", { ids });
      router.refresh();
    } catch (error) {
      setClients(previous);
      throw error;
    }
  };

  const remove = async (client: ClientDTO) => {
    const body = `Removes them from the site${client.logo ? " and deletes the uploaded logo" : ""}. This cannot be undone.`;
    if (!(await confirm({ title: `Delete “${client.name}”?`, body, confirmLabel: "Delete", tone: "danger" }))) return;
    try {
      await api.delete(`/api/admin/clients/${client.id}`);
      setClients((list) => list.filter((c) => c.id !== client.id));
      router.refresh();
      toast.success("Client deleted", client.name);
    } catch (error) {
      toast.error("Could not delete the client", errorMessage(error));
    }
  };

  return (
    <>
      <PageHeader
        number="06"
        eyebrow={
          <>
            <span className="max-lg:hidden">Content · </span>
            {plural(clients.length, "client")} · {clients.filter((c) => c.showInWall).length} on the wall
          </>
        }
        title="Clients"
        description="The logos on your home page. Drag to reorder."
        actions={
          <Button icon="plus" onClick={() => setEditing("new")} className="max-lg:!w-full">
            New client
          </Button>
        }
      />
      {clients.length === 0 ? (
        <div className="ka-panel">
          <EmptyState icon="clients" title="No clients yet" line="Add the brands you have cut for." action={<Button icon="plus" onClick={() => setEditing("new")}>New client</Button>} />
        </div>
      ) : (
        <div className={`ka-panel !rounded-[30px] p-3 sm:p-5 ${WALL}`}>
          <SortableGrid
            items={clients}
            getLabel={(c) => c.name}
            onReorder={reorder}
            renderItem={(client, { handle }) => (
              <div className="ka-panel ka-panel-lift flex h-full min-w-0 flex-col items-center gap-2 p-2 pb-3 text-center">
                <div className="flex w-full items-center justify-between">
                  {handle}
                  <span className="flex">
                    <IconButton icon="edit" label={`Edit ${client.name}`} onClick={() => setEditing(client)} />
                    <IconButton icon="trash" tone="danger" label={`Delete ${client.name}`} onClick={() => void remove(client)} />
                  </span>
                </div>
                <div className="flex h-[96px] w-full items-center justify-center overflow-hidden">
                  <Logo src={client.logoUrl} height={Math.min(client.wallHeight, 96)} look={client.logoStyle} />
                </div>
                <span className="w-full break-words text-[14px] font-bold text-ink">{client.name}</span>
                {client.industry && <span className="w-full break-words font-mono text-[10.5px] uppercase tracking-[.1em] text-mono">{client.industry}</span>}
                {client.logo?.broken && (
                  <BrokenNote action={<Button variant="secondary" size="sm" icon="upload" onClick={() => setEditing(client)}>Replace logo</Button>} />
                )}
                <span className="mt-auto flex flex-wrap justify-center gap-1.5 pt-1">
                  {client.showInWall && <Badge tone="teal">Wall</Badge>}
                  {client.showInMarquee && <Badge tone="orange">Marquee</Badge>}
                  {!client.showInWall && !client.showInMarquee && <Badge>Not shown</Badge>}
                </span>
              </div>
            )}
          />
        </div>
      )}
      {editing !== null && (
        <ClientDialog
          client={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setClients((list) => (list.some((c) => c.id === saved.id) ? list.map((c) => (c.id === saved.id ? saved : c)) : [...list, saved]));
            setEditing(null);
            router.refresh();
            toast.success("Client saved", saved.name);
          }}
        />
      )}
    </>
  );
}
