ALTER TABLE "clients" ADD COLUMN "logo_style" text DEFAULT 'mono' NOT NULL;--> statement-breakpoint
-- A logo uploaded before this column existed was shown in its own colours: keep it that way.
UPDATE "clients" SET "logo_style" = 'original' WHERE "logo_asset_id" IS NOT NULL;
