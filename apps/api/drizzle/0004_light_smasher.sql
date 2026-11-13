CREATE TABLE "prompt_tags" (
	"prompt_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"assigned_by" text DEFAULT 'user' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prompt_tags_prompt_id_tag_id_pk" PRIMARY KEY("prompt_id","tag_id"),
	CONSTRAINT "prompt_tags_assigned_by_check" CHECK ("prompt_tags"."assigned_by" in ('user', 'admin'))
);
--> statement-breakpoint
CREATE TABLE "tag_aliases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tag_id" uuid NOT NULL,
	"alias" text NOT NULL,
	"locale" text DEFAULT 'und' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name_zh" text NOT NULL,
	"name_en" text,
	"category" text,
	"status" text DEFAULT 'active' NOT NULL,
	"usage_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tags_slug_unique" UNIQUE("slug"),
	CONSTRAINT "tags_status_check" CHECK ("tags"."status" in ('active', 'hidden'))
);
--> statement-breakpoint
ALTER TABLE "prompt_tags" ADD CONSTRAINT "prompt_tags_prompt_id_prompts_id_fk" FOREIGN KEY ("prompt_id") REFERENCES "public"."prompts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_tags" ADD CONSTRAINT "prompt_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tag_aliases" ADD CONSTRAINT "tag_aliases_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "prompt_tags_tag_idx" ON "prompt_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE INDEX "prompt_tags_prompt_idx" ON "prompt_tags" USING btree ("prompt_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tag_aliases_alias_locale_idx" ON "tag_aliases" USING btree ("alias","locale");--> statement-breakpoint
CREATE INDEX "tag_aliases_tag_idx" ON "tag_aliases" USING btree ("tag_id");--> statement-breakpoint
CREATE INDEX "tags_status_usage_idx" ON "tags" USING btree ("status","usage_count");--> statement-breakpoint
CREATE INDEX "tags_category_idx" ON "tags" USING btree ("category");
--> statement-breakpoint
CREATE INDEX "prompts_search_trgm_idx" ON "prompts" USING gin ("search_text" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "prompts_search_tsv_idx" ON "prompts" USING gin (to_tsvector('simple', coalesce("search_text", '')));--> statement-breakpoint
CREATE INDEX "tags_name_trgm_idx" ON "tags" USING gin ((coalesce("name_zh", '') || ' ' || coalesce("name_en", '')) gin_trgm_ops);
