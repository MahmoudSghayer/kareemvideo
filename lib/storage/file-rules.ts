// No server-only imports: the dashboard pre-validates uploads with this same table.
import { extensionOf, sanitizeFilename } from "./keys";

export type AssetKind = "image" | "video" | "document" | "archive" | "code" | "other";
export type BucketKind = "public" | "private";

export const UPLOAD_PURPOSES = [
  "portfolio-video",
  "portfolio-image",
  "cover",
  "screenshot",
  "client-logo",
  "hero-picture",
  "grade-picture",
  "about-picture",
  "download-file",
] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

export interface UploadLimits {
  imageBytes: number;
  videoBytes: number;
  downloadBytes: number;
}

interface FileType {
  kind: AssetKind;
  /** The first entry is the canonical type; the rest are what browsers also report. */
  mimes: string[];
}

function types(kind: AssetKind, table: Record<string, string>): Record<string, FileType> {
  return Object.fromEntries(
    Object.entries(table).map(([ext, mimes]) => [ext, { kind, mimes: mimes.split(" ") }]),
  );
}

const IMAGES = types("image", {
  jpg: "image/jpeg image/jpg image/pjpeg",
  jpeg: "image/jpeg image/jpg image/pjpeg",
  png: "image/png image/x-png",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
});

const VIDEOS = types("video", {
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  m4v: "video/x-m4v video/mp4 video/m4v",
});

function pick(table: Record<string, FileType>, exts: string[]): Record<string, FileType> {
  return Object.fromEntries(exts.map((ext) => [ext, table[ext] as FileType]));
}

const DOWNLOADS: Record<string, FileType> = {
  ...types("archive", {
    zip: "application/zip application/x-zip-compressed application/x-zip multipart/x-zip",
    rar: "application/vnd.rar application/x-rar-compressed application/x-rar",
    "7z": "application/x-7z-compressed",
    tar: "application/x-tar",
    gz: "application/gzip application/x-gzip application/x-compressed-tar",
    tgz: "application/gzip application/x-gzip application/x-compressed-tar application/x-compressed",
    bz2: "application/x-bzip2 application/x-bzip",
    xz: "application/x-xz",
  }),
  ...types("document", {
    pdf: "application/pdf",
    txt: "text/plain",
    md: "text/markdown text/plain text/x-markdown",
    epub: "application/epub+zip",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    csv: "text/csv text/plain application/csv application/vnd.ms-excel",
    json: "application/json text/json text/plain",
    xml: "application/xml text/xml",
    yaml: "application/yaml application/x-yaml text/yaml text/x-yaml text/plain",
    yml: "application/yaml application/x-yaml text/yaml text/x-yaml text/plain",
  }),
  ...types("code", {
    js: "text/javascript application/javascript application/x-javascript text/plain",
    mjs: "text/javascript application/javascript text/plain",
    cjs: "text/javascript application/javascript application/node text/plain",
    ts: "text/typescript application/typescript application/x-typescript video/mp2t text/vnd.trolltech.linguist text/plain",
    jsx: "text/jsx text/javascript text/plain",
    tsx: "text/tsx text/typescript text/plain",
    py: "text/x-python text/x-python-script application/x-python-code text/plain",
    sh: "application/x-sh text/x-sh application/x-shellscript text/x-shellscript text/plain",
    bat: "application/x-bat application/bat application/x-msdos-program application/x-msdownload text/plain",
    cmd: "application/cmd application/x-msdos-program application/x-msdownload text/plain",
    ps1: "application/x-powershell text/x-powershell text/plain",
    lua: "text/x-lua text/x-luasrc text/plain",
    rb: "text/x-ruby application/x-ruby text/plain",
    php: "application/x-httpd-php application/x-php text/x-php text/php text/plain",
    go: "text/x-go text/x-gosrc text/plain",
    rs: "text/rust text/x-rust text/x-rustsrc text/plain",
    c: "text/x-c text/x-csrc text/plain",
    cpp: "text/x-c++src text/x-c++ text/x-c text/plain",
    h: "text/x-c text/x-chdr text/plain",
    java: "text/x-java-source text/x-java text/plain",
    kt: "text/x-kotlin text/plain",
    swift: "text/x-swift text/plain",
    cs: "text/x-csharp text/plain",
    html: "text/html text/plain",
    css: "text/css text/plain",
    sql: "application/sql application/x-sql text/x-sql text/plain",
    ipynb: "application/x-ipynb+json application/json text/plain",
  }),
  ...types("other", {
    exe: "application/vnd.microsoft.portable-executable application/x-msdownload application/x-msdos-program application/exe application/x-exe",
    msi: "application/x-msi application/x-msdownload application/x-ole-storage application/x-msinstaller",
    dmg: "application/x-apple-diskimage",
    pkg: "application/vnd.apple.installer+xml application/x-newton-compatible-pkg application/x-xar",
    deb: "application/vnd.debian.binary-package application/x-debian-package application/x-deb",
    rpm: "application/x-rpm application/x-redhat-package-manager",
    appimage: "application/vnd.appimage application/x-appimage application/x-iso9660-appimage",
    apk: "application/vnd.android.package-archive",
    jar: "application/java-archive application/x-java-archive application/zip",
    wasm: "application/wasm",
    jsxbin: "application/octet-stream text/plain",
    aep: "application/vnd.adobe.aftereffects.project",
    aet: "application/vnd.adobe.aftereffects.template",
    prproj: "application/vnd.adobe.premiere.project application/gzip application/x-gzip",
    mogrt: "application/vnd.adobe.motion-graphics-template application/zip application/x-zip-compressed",
    ffx: "application/vnd.adobe.aftereffects.preset",
    prfpset: "application/xml text/xml",
    cube: "application/x-cube text/plain chemical/x-cube",
    look: "application/xml text/xml text/plain",
    "3dl": "application/x-3dl text/plain",
    lut: "application/x-lut text/plain",
    xmp: "application/rdf+xml application/xml text/xml",
    drx: "application/xml text/xml",
    drfx: "application/zip application/x-zip-compressed",
    setting: "text/plain",
    otf: "font/otf application/vnd.ms-opentype application/x-font-otf application/x-font-opentype",
    ttf: "font/ttf application/x-font-ttf application/x-font-truetype",
    woff: "font/woff application/font-woff application/x-font-woff",
    woff2: "font/woff2 application/font-woff2",
    psd: "image/vnd.adobe.photoshop application/x-photoshop application/photoshop",
    ai: "application/postscript application/illustrator application/vnd.adobe.illustrator application/pdf",
    mp3: "audio/mpeg audio/mp3",
    wav: "audio/wav audio/x-wav audio/wave audio/vnd.wave",
  }),
  ...pick(VIDEOS, ["mp4", "mov", "webm"]),
  ...pick(IMAGES, ["png", "jpg", "jpeg", "webp", "gif"]),
};

interface PurposeRule {
  bucket: BucketKind;
  folder: string;
  types: Record<string, FileType>;
  limit: keyof UploadLimits;
}

export const PURPOSE_RULES: Record<UploadPurpose, PurposeRule> = {
  "portfolio-video": {
    bucket: "public",
    folder: "portfolio/video",
    types: VIDEOS,
    limit: "videoBytes",
  },
  "portfolio-image": {
    bucket: "public",
    folder: "portfolio/image",
    types: IMAGES,
    limit: "imageBytes",
  },
  cover: {
    bucket: "public",
    folder: "covers",
    types: pick(IMAGES, ["jpg", "jpeg", "png", "webp", "avif"]),
    limit: "imageBytes",
  },
  screenshot: { bucket: "public", folder: "screenshots", types: IMAGES, limit: "imageBytes" },
  "client-logo": {
    bucket: "public",
    folder: "clients",
    types: pick(IMAGES, ["png", "webp", "jpg", "jpeg", "avif"]),
    limit: "imageBytes",
  },
  "hero-picture": {
    bucket: "public",
    folder: "hero",
    types: pick(IMAGES, ["jpg", "jpeg", "png", "webp", "avif"]),
    limit: "imageBytes",
  },
  "grade-picture": {
    bucket: "public",
    folder: "grade",
    types: pick(IMAGES, ["jpg", "jpeg", "png", "webp", "avif"]),
    limit: "imageBytes",
  },
  "about-picture": {
    bucket: "public",
    folder: "about",
    types: pick(IMAGES, ["jpg", "jpeg", "png", "webp", "avif"]),
    limit: "imageBytes",
  },
  "download-file": {
    bucket: "private",
    folder: "downloads",
    types: DOWNLOADS,
    limit: "downloadBytes",
  },
};

export type FileRuleError =
  | "unsupported_type"
  | "mime_mismatch"
  | "too_large"
  | "empty_file"
  | "bad_filename";

export type UploadValidation =
  | {
      ok: true;
      ext: string;
      mimeType: string;
      kind: AssetKind;
      bucket: BucketKind;
      folder: string;
    }
  | { ok: false; error: FileRuleError };

export function validateUpload(
  input: { purpose: UploadPurpose; filename: string; contentType: string; size: number },
  limits: UploadLimits,
): UploadValidation {
  const rule = PURPOSE_RULES[input.purpose];
  const fail = (error: FileRuleError): UploadValidation => ({ ok: false, error });

  const filename = sanitizeFilename(input.filename);
  if (!filename || input.filename.length > 1000) return fail("bad_filename");
  const ext = extensionOf(filename);
  if (!Object.prototype.hasOwnProperty.call(rule.types, ext)) return fail("unsupported_type");
  const type = rule.types[ext] as FileType;

  // "application/octet-stream" is what browsers send when they don't know, not a claim.
  const declared = input.contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (declared && declared !== "application/octet-stream" && !type.mimes.includes(declared)) {
    return fail("mime_mismatch");
  }
  if (!Number.isInteger(input.size) || input.size <= 0) return fail("empty_file");
  if (input.size > limits[rule.limit]) return fail("too_large");

  return {
    ok: true,
    ext,
    mimeType:
      rule.bucket === "private" ? "application/octet-stream" : (type.mimes[0] as string),
    kind: type.kind,
    bucket: rule.bucket,
    folder: rule.folder,
  };
}
