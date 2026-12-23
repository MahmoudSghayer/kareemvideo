import type { StorageHealth } from "@/lib/storage/health";

export interface SessionDTO {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  ip: string | null;
  userAgent: string | null;
  current: boolean;
}

export interface AttemptDTO {
  ip: string;
  kind: "login" | "setup" | "change-pin";
  success: boolean;
  createdAt: string;
}

export interface HealthDTO {
  db: { ok: boolean; latencyMs: number };
  storage: StorageHealth;
  setupTokenPresent: boolean;
  uploadLimits: { imageBytes: number; videoBytes: number; downloadBytes: number };
}
