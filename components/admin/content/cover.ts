// Turning a picture into a cut's preview image.
import { api } from "@/lib/admin/api";
import { prepareForUpload } from "@/lib/admin/image-prep";
import { uploadFile, type AssetDTO, type UploadLimits, type UploadProgress } from "@/lib/admin/upload";

export async function uploadCover(
  file: File,
  limits: UploadLimits,
  options: { signal?: AbortSignal; onProgress?: (progress: UploadProgress) => void } = {},
): Promise<AssetDTO> {
  const prepared = await prepareForUpload(file, "cover");
  return uploadFile(prepared, { purpose: "cover", limits, ...options });
}

/** Best effort: the server refuses to delete anything that is attached to something. */
export const deleteAssetQuietly = (id: string): Promise<unknown> =>
  api.delete(`/api/admin/assets/${id}`, { keepalive: true }).catch(() => {});

export const frameFile = (blob: Blob, name = "frame"): File =>
  new File([blob], `${name}.jpg`, { type: "image/jpeg" });
