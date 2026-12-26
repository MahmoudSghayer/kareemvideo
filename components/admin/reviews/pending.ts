"use client";

// How many reviews wait for the owner, for the sidebar's badge. One number for every sidebar on the
// page; the Reviews page sets it from what it has just read.
import { useEffect, useSyncExternalStore } from "react";
import { api } from "@/lib/admin/api";
import { reviewsPath, type ReviewList } from "./model";

let pending = 0;
const listeners = new Set<() => void>();

export function setPendingReviews(count: number): void {
  if (count === pending) return;
  pending = count;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Asks for the number across all cuts. */
export function refreshPendingReviews(): void {
  api
    .get<ReviewList>(reviewsPath("pending", 1))
    .then(({ counts }) => setPendingReviews(counts.pending))
    // No badge is better than an error on every screen.
    .catch(() => {});
}

/** `when` asks again, e.g. the address of the screen: comments arrive while the studio is open. */
export function usePendingReviews(when: string): number {
  useEffect(refreshPendingReviews, [when]);
  return useSyncExternalStore(subscribe, () => pending, () => 0);
}
