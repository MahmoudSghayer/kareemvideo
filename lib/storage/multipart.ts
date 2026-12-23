const MIB = 1024 * 1024;

export const SINGLE_UPLOAD_MAX_BYTES = 64 * MIB;
export const PART_SIZE_BYTES = 16 * MIB;
export const MAX_PARTS = 1000;
export const MAX_PARTS_PER_SIGN = 50;

export function planMultipart(size: number): { partSize: number; partCount: number } {
  const partSize = Math.max(PART_SIZE_BYTES, Math.ceil(size / MAX_PARTS / MIB) * MIB);
  return { partSize, partCount: Math.ceil(size / partSize) };
}

export function partLength(
  partNumber: number,
  layout: { size: number; partSize: number; partCount: number },
): number {
  return partNumber < layout.partCount
    ? layout.partSize
    : layout.size - layout.partSize * (layout.partCount - 1);
}
