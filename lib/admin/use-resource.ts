"use client";

// Client data that may need refetching. Seed it from the server component so nothing flashes:
//
//   const list = useResource<Item[]>("/api/admin/items", { initialData: props.items });
//   list.mutate((items) => items.filter((i) => i.id !== id));  // optimistic
//   await list.reload();
//
// Data that must appear after an action is reloaded here. A router.refresh() alone is not enough:
// Next 15 may never draw its answer (vercel/next.js#86151).

import { useCallback, useEffect, useRef, useState } from "react";
import { api, isAbortError, type ApiError } from "./api";

export interface Resource<T> {
  data: T | undefined;
  error: ApiError | null;
  loading: boolean;
  reload: () => Promise<void>;
  mutate: (next: T | ((current: T) => T)) => void;
}

export function useResource<T>(
  path: string | null,
  { initialData }: { initialData?: T } = {},
): Resource<T> {
  const [data, setData] = useState<T | undefined>(initialData);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(initialData === undefined && path !== null);
  const controller = useRef<AbortController | null>(null);
  const seededPath = useRef(initialData === undefined ? null : path);

  const reload = useCallback(async () => {
    if (path === null) return;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setLoading(true);
    try {
      const next = await api.get<T>(path, { signal: current.signal });
      setData(next);
      setError(null);
    } catch (cause) {
      if (isAbortError(cause)) return;
      setError(cause as ApiError);
    }
    if (controller.current === current) setLoading(false);
  }, [path]);

  useEffect(() => {
    if (path === null || seededPath.current === path) return;
    seededPath.current = null;
    void reload();
    return () => controller.current?.abort();
  }, [path, reload]);

  // router.refresh() hands down new server data; adopt it. Compared by content, not reference,
  // so an inline `props.items ?? []` neither loops nor undoes an optimistic update. New initial
  // data with the same content as the last one is therefore ignored.
  const seed = useRef(initialData);
  seed.current = initialData;
  const seedContent = JSON.stringify(initialData);
  useEffect(() => {
    if (seed.current !== undefined) setData(seed.current);
  }, [seedContent]);

  const mutate = useCallback((next: T | ((current: T) => T)) => {
    setData((current) => {
      if (typeof next !== "function") return next;
      return current === undefined ? current : (next as (value: T) => T)(current);
    });
  }, []);

  return { data, error, loading, reload, mutate };
}
