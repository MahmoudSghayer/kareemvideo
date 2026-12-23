CREATE TABLE "rate_limit_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"bucket" text NOT NULL,
	"subject" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "name_ar" text;--> statement-breakpoint
CREATE INDEX "rate_limit_events_bucket_subject_created_at_idx" ON "rate_limit_events" USING btree ("bucket","subject","created_at");--> statement-breakpoint
CREATE INDEX "rate_limit_events_created_at_idx" ON "rate_limit_events" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "clients_logo_asset_id_unique" ON "clients" USING btree ("logo_asset_id");--> statement-breakpoint
CREATE UNIQUE INDEX "download_files_asset_id_unique" ON "download_files" USING btree ("asset_id");--> statement-breakpoint
CREATE UNIQUE INDEX "download_screenshots_asset_id_unique" ON "download_screenshots" USING btree ("asset_id");--> statement-breakpoint
CREATE UNIQUE INDEX "downloads_cover_asset_id_unique" ON "downloads" USING btree ("cover_asset_id");--> statement-breakpoint
CREATE UNIQUE INDEX "portfolio_items_media_asset_id_unique" ON "portfolio_items" USING btree ("media_asset_id");--> statement-breakpoint
CREATE UNIQUE INDEX "portfolio_items_cover_asset_id_unique" ON "portfolio_items" USING btree ("cover_asset_id");