"use client";

// Publish, feature and delete for a single cut, shared by every list of cuts.
import { useRouter } from "next/navigation";
import { useConfirm, useToast } from "@/components/admin/ui";
import { api, isApiError } from "@/lib/admin/api";
import type { PortfolioItemDTO } from "@/lib/content/types";

const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

export const errorMessage = (error: unknown): string =>
  isApiError(error)
    ? [error.message, ...Object.values(error.fields ?? {}).map(([first]) => first ?? "")].filter(Boolean).map(sentence).join(" ")
    : "Something went wrong. Try again.";

export function deletionNote(item: PortfolioItemDTO): string {
  const files = [item.media && `its ${item.mediaType}`, item.cover && "its preview image"].filter(Boolean);
  return `Removes the card from the site${files.length ? ` and deletes ${files.join(" and ")}` : ""}. This cannot be undone.`;
}

export function useCutActions(
  setItems: (update: (items: PortfolioItemDTO[]) => PortfolioItemDTO[]) => void,
) {
  const confirm = useConfirm();
  const toast = useToast();
  const router = useRouter();

  const replace = (saved: PortfolioItemDTO) => {
    setItems((list) => list.map((item) => (item.id === saved.id ? saved : item)));
    router.refresh();
  };

  const patch = async (item: PortfolioItemDTO, change: Partial<PortfolioItemDTO>, done: string) => {
    const optimistic = { ...item, ...change };
    setItems((list) => list.map((i) => (i.id === item.id ? optimistic : i)));
    try {
      const { item: saved } = await api.patch<{ item: PortfolioItemDTO }>(`/api/admin/portfolio/${item.id}`, change);
      replace(saved);
      toast.success(done, item.title);
    } catch (error) {
      setItems((list) => list.map((i) => (i.id === item.id ? item : i)));
      toast.error("Could not save that", errorMessage(error));
    }
  };

  return {
    replace,
    togglePublish: (item: PortfolioItemDTO) =>
      item.status === "published"
        ? patch(item, { status: "draft" }, "Unpublished")
        : patch(item, { status: "published" }, "Published"),
    toggleFeatured: (item: PortfolioItemDTO) =>
      patch(item, { isFeatured: !item.isFeatured }, item.isFeatured ? "No longer featured" : "Featured"),
    remove: async (item: PortfolioItemDTO) => {
      const yes = await confirm({ title: `Delete “${item.title}”?`, body: deletionNote(item), confirmLabel: "Delete", tone: "danger" });
      if (!yes) return false;
      try {
        await api.delete(`/api/admin/portfolio/${item.id}`);
        setItems((list) => list.filter((i) => i.id !== item.id));
        router.refresh();
        toast.success("Cut deleted", item.title);
        return true;
      } catch (error) {
        toast.error("Could not delete the cut", errorMessage(error));
        return false;
      }
    },
  };
}
