export class StorageNotConfiguredError extends Error {
  constructor() {
    super("R2 storage is not configured");
    this.name = "StorageNotConfiguredError";
  }
}

export interface CorsRule {
  AllowedOrigins: string[];
  AllowedMethods: string[];
  AllowedHeaders: string[];
  ExposeHeaders: string[];
  MaxAgeSeconds: number;
}

export class CorsNotPermittedError extends Error {
  constructor(readonly corsRules: CorsRule[]) {
    super(
      "This R2 token is not allowed to change bucket settings. Add the rules to both buckets " +
        "in the Cloudflare dashboard (R2 > bucket > Settings > CORS policy).",
    );
    this.name = "CorsNotPermittedError";
  }
}
