CREATE TABLE "site_media" (
	"slot" text PRIMARY KEY NOT NULL,
	"asset_id" uuid,
	"options" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_media_slot_check" CHECK ("site_media"."slot" IN ('hero'))
);
--> statement-breakpoint
ALTER TABLE "site_media" ADD CONSTRAINT "site_media_asset_id_media_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "site_media_asset_id_unique" ON "site_media" USING btree ("asset_id");