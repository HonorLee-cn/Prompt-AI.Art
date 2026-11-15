CREATE TABLE "media_migration_items" (
	"job_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"bytes" bigint DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_migration_items_job_id_media_id_pk" PRIMARY KEY("job_id","media_id"),
	CONSTRAINT "media_migration_items_state_check" CHECK ("media_migration_items"."state" in ('queued', 'uploading', 'ready', 'failed', 'skipped'))
);
--> statement-breakpoint
CREATE TABLE "media_migration_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"completed" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"total_bytes" bigint DEFAULT 0 NOT NULL,
	"completed_bytes" bigint DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_migration_jobs_status_check" CHECK ("media_migration_jobs"."status" in ('pending', 'running', 'paused', 'completed', 'failed', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "remote_state" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "remote_provider" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "remote_key" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "remote_etag" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "remote_uploaded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "remote_error" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "remote_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "media_migration_items" ADD CONSTRAINT "media_migration_items_job_id_media_migration_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."media_migration_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_migration_items" ADD CONSTRAINT "media_migration_items_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_migration_items_job_state_idx" ON "media_migration_items" USING btree ("job_id","state");--> statement-breakpoint
CREATE INDEX "media_migration_jobs_created_idx" ON "media_migration_jobs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "media_remote_state_idx" ON "media" USING btree ("remote_state");--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_remote_state_check" CHECK ("media"."remote_state" in ('none', 'pending', 'uploading', 'ready', 'failed'));