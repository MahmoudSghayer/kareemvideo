import { z } from "zod";

export const uploadMetaSchema = z.object({
  width: z.int().min(1).max(100_000).optional(),
  height: z.int().min(1).max(100_000).optional(),
  durationSeconds: z.number().min(0).max(1_000_000).optional(),
  blurDataUrl: z
    .string()
    .max(4096)
    .regex(/^data:image\/[a-z0-9.+-]+[;,]/, "Must be a data:image/ URL")
    .optional(),
});

export const assetIdSchema = z.uuid();
