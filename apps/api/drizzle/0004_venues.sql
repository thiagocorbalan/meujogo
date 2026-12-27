CREATE TABLE "venue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"name" text,
	"address" text,
	"lat" double precision,
	"lng" double precision,
	"maps_url" text,
	"vest_set" jsonb NOT NULL,
	"is_default" boolean NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "venue_default_not_archived" CHECK (not "venue"."is_default" or "venue"."archived_at" is null)
);
--> statement-breakpoint
ALTER TABLE "venue" ADD CONSTRAINT "venue_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "venue_single_default_idx" ON "venue" USING btree ("group_id") WHERE "venue"."is_default";--> statement-breakpoint
CREATE INDEX "venue_group_id_idx" ON "venue" USING btree ("group_id");