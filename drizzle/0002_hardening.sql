CREATE TABLE "storage_tombstones" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"bucket" text NOT NULL,
	"storage_key" text NOT NULL,
	"delete_after" timestamp with time zone NOT NULL,
	CONSTRAINT "storage_tombstones_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "etag" text;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "link_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "broken_at" timestamp with time zone;