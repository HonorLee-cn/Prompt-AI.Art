CREATE TABLE "favorite_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "favorites" (
	"user_id" uuid NOT NULL,
	"prompt_id" uuid NOT NULL,
	"folder_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "favorites_user_id_prompt_id_pk" PRIMARY KEY("user_id","prompt_id")
);
--> statement-breakpoint
CREATE TABLE "prompt_media" (
	"prompt_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"role" text DEFAULT 'main' NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "prompt_media_prompt_id_media_id_pk" PRIMARY KEY("prompt_id","media_id"),
	CONSTRAINT "prompt_media_role_check" CHECK ("prompt_media"."role" in ('main', 'gallery'))
);
--> statement-breakpoint
CREATE TABLE "prompt_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prompt_id" uuid NOT NULL,
	"content_hash" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"editor_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prompts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"short_code" text NOT NULL,
	"external_ref" text,
	"owner_id" uuid,
	"type" text DEFAULT 'image' NOT NULL,
	"title" text,
	"prompt_zh" text,
	"prompt_en" text,
	"negative_prompt" text,
	"lang_primary" text,
	"nsfw_level" smallint DEFAULT 0 NOT NULL,
	"admin_nsfw_level" smallint,
	"visibility" text DEFAULT 'private' NOT NULL,
	"review_status" text DEFAULT 'none' NOT NULL,
	"review_note" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"content_hash" text NOT NULL,
	"reviewed_hash" text,
	"blocked_at" timestamp with time zone,
	"blocked_reason" text,
	"source" text DEFAULT 'web' NOT NULL,
	"source_url" text,
	"source_site" text,
	"credit" text,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"search_text" text,
	"featured" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"views_count" integer DEFAULT 0 NOT NULL,
	"copies_count" integer DEFAULT 0 NOT NULL,
	"favorites_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "prompts_slug_unique" UNIQUE("slug"),
	CONSTRAINT "prompts_short_code_unique" UNIQUE("short_code"),
	CONSTRAINT "prompts_type_check" CHECK ("prompts"."type" in ('image', 'video')),
	CONSTRAINT "prompts_visibility_check" CHECK ("prompts"."visibility" in ('private', 'public')),
	CONSTRAINT "prompts_review_status_check" CHECK ("prompts"."review_status" in ('none', 'pending', 'approved')),
	CONSTRAINT "prompts_nsfw_check" CHECK ("prompts"."nsfw_level" between 0 and 2),
	CONSTRAINT "prompts_admin_nsfw_check" CHECK ("prompts"."admin_nsfw_level" is null or "prompts"."admin_nsfw_level" between 0 and 2),
	CONSTRAINT "prompts_source_check" CHECK ("prompts"."source" in ('web', 'extension', 'comfyui', 'api', 'import')),
	CONSTRAINT "prompts_lang_check" CHECK ("prompts"."lang_primary" is null or "prompts"."lang_primary" in ('zh', 'en', 'other'))
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prompt_id" uuid NOT NULL,
	"reporter_id" uuid,
	"reason" text NOT NULL,
	"detail" text,
	"status" text DEFAULT 'open' NOT NULL,
	"handled_by" uuid,
	"handled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_status_check" CHECK ("reports"."status" in ('open', 'resolved', 'dismissed')),
	CONSTRAINT "reports_reason_check" CHECK ("reports"."reason" in ('copyright', 'nsfw', 'spam', 'other'))
);
--> statement-breakpoint
CREATE TABLE "review_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prompt_id" uuid NOT NULL,
	"revision_id" uuid,
	"action" text NOT NULL,
	"actor_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "favorite_folders" ADD CONSTRAINT "favorite_folders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_prompt_id_prompts_id_fk" FOREIGN KEY ("prompt_id") REFERENCES "public"."prompts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_folder_id_favorite_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."favorite_folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_media" ADD CONSTRAINT "prompt_media_prompt_id_prompts_id_fk" FOREIGN KEY ("prompt_id") REFERENCES "public"."prompts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_media" ADD CONSTRAINT "prompt_media_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_revisions" ADD CONSTRAINT "prompt_revisions_prompt_id_prompts_id_fk" FOREIGN KEY ("prompt_id") REFERENCES "public"."prompts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_revisions" ADD CONSTRAINT "prompt_revisions_editor_id_users_id_fk" FOREIGN KEY ("editor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompts" ADD CONSTRAINT "prompts_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompts" ADD CONSTRAINT "prompts_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_prompt_id_prompts_id_fk" FOREIGN KEY ("prompt_id") REFERENCES "public"."prompts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_handled_by_users_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_prompt_id_prompts_id_fk" FOREIGN KEY ("prompt_id") REFERENCES "public"."prompts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_revision_id_prompt_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."prompt_revisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "favorite_folders_user_idx" ON "favorite_folders" USING btree ("user_id","sort");--> statement-breakpoint
CREATE INDEX "favorites_user_idx" ON "favorites" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "favorites_folder_idx" ON "favorites" USING btree ("folder_id");--> statement-breakpoint
CREATE INDEX "prompt_media_media_idx" ON "prompt_media" USING btree ("media_id");--> statement-breakpoint
CREATE INDEX "prompt_revisions_prompt_idx" ON "prompt_revisions" USING btree ("prompt_id","created_at");--> statement-breakpoint
CREATE INDEX "prompts_owner_idx" ON "prompts" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "prompts_pending_idx" ON "prompts" USING btree ("created_at") WHERE "prompts"."review_status" = 'pending';--> statement-breakpoint
CREATE INDEX "prompts_public_idx" ON "prompts" USING btree ("published_at","id") WHERE "prompts"."visibility" = 'public' and "prompts"."review_status" = 'approved' and "prompts"."blocked_at" is null and "prompts"."deleted_at" is null and "prompts"."content_hash" = "prompts"."reviewed_hash";--> statement-breakpoint
CREATE UNIQUE INDEX "prompts_external_ref_idx" ON "prompts" USING btree ("external_ref") WHERE "prompts"."external_ref" is not null;--> statement-breakpoint
CREATE INDEX "reports_status_idx" ON "reports" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "review_logs_prompt_idx" ON "review_logs" USING btree ("prompt_id","created_at");