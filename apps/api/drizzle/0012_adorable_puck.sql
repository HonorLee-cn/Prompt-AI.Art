ALTER TABLE "share_links" ADD COLUMN "recommended" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "share_links_sort_idx" ON "share_links" USING btree ("active","sort_order","created_at");