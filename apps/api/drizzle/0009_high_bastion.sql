DROP INDEX "ai_jobs_cache_idx";--> statement-breakpoint
ALTER TABLE "ai_jobs" ADD COLUMN "language" text DEFAULT 'zh' NOT NULL;--> statement-breakpoint
CREATE INDEX "ai_jobs_cache_idx" ON "ai_jobs" USING btree ("image_sha256","model","prompt_version","language","status");--> statement-breakpoint
ALTER TABLE "ai_jobs" ADD CONSTRAINT "ai_jobs_language_check" CHECK ("ai_jobs"."language" in ('zh', 'en'));