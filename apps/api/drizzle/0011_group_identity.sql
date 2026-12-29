CREATE TABLE "group_slug_history" (
	"slug" text PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "group" ADD COLUMN "emblem_key" text;--> statement-breakpoint
ALTER TABLE "group" ADD COLUMN "accent_color" text;--> statement-breakpoint
ALTER TABLE "group_slug_history" ADD CONSTRAINT "group_slug_history_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_slug_history_group_id_idx" ON "group_slug_history" USING btree ("group_id");--> statement-breakpoint
ALTER TABLE "group" ADD CONSTRAINT "group_accent_color_format" CHECK ("group"."accent_color" ~ '^#[0-9A-F]{6}$');