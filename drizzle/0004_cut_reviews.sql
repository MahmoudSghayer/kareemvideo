CREATE TABLE "cut_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_item_id" uuid NOT NULL,
	"rating" smallint NOT NULL,
	"comment" text,
	"author_name" text,
	"status" text NOT NULL,
	"visitor_hash" text NOT NULL,
	"lang" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cut_reviews_portfolio_item_id_visitor_hash_unique" UNIQUE("portfolio_item_id","visitor_hash"),
	CONSTRAINT "cut_reviews_rating_check" CHECK ("cut_reviews"."rating" BETWEEN 1 AND 5),
	CONSTRAINT "cut_reviews_status_check" CHECK ("cut_reviews"."status" IN ('pending','approved','hidden')),
	CONSTRAINT "cut_reviews_lang_check" CHECK ("cut_reviews"."lang" IN ('en','ar'))
);
--> statement-breakpoint
ALTER TABLE "cut_reviews" ADD CONSTRAINT "cut_reviews_portfolio_item_id_portfolio_items_id_fk" FOREIGN KEY ("portfolio_item_id") REFERENCES "public"."portfolio_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cut_reviews_portfolio_item_id_status_idx" ON "cut_reviews" USING btree ("portfolio_item_id","status");--> statement-breakpoint
CREATE INDEX "cut_reviews_status_created_at_idx" ON "cut_reviews" USING btree ("status","created_at");