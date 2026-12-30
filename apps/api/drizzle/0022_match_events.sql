CREATE TYPE "public"."match_event_type" AS ENUM('goal', 'own_goal', 'missed_penalty', 'substitution', 'goalkeeper_change', 'injury');--> statement-breakpoint
CREATE TABLE "match_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"match_id" uuid NOT NULL,
	"client_event_id" uuid NOT NULL,
	"type" "match_event_type" NOT NULL,
	"minute_s" integer,
	"team_id" uuid NOT NULL,
	"player_id" uuid,
	"related_player_id" uuid,
	"payload" jsonb NOT NULL,
	"created_by" text,
	"voided_at" timestamp with time zone,
	"voided_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_event_match_id_client_event_id_unique" UNIQUE("match_id","client_event_id"),
	CONSTRAINT "match_event_minute_min" CHECK ("match_event"."minute_s" >= 0),
	CONSTRAINT "match_event_related_player_is_another" CHECK ("match_event"."related_player_id" <> "match_event"."player_id"),
	CONSTRAINT "match_event_voided_by_has_date" CHECK ("match_event"."voided_by" is null or "match_event"."voided_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "match_event" ADD CONSTRAINT "match_event_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_event" ADD CONSTRAINT "match_event_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_event" ADD CONSTRAINT "match_event_voided_by_user_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_event" ADD CONSTRAINT "match_event_match_fk" FOREIGN KEY ("group_id","session_id","match_id") REFERENCES "public"."match"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_event" ADD CONSTRAINT "match_event_team_fk" FOREIGN KEY ("group_id","session_id","team_id") REFERENCES "public"."team"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_event" ADD CONSTRAINT "match_event_player_fk" FOREIGN KEY ("group_id","player_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_event" ADD CONSTRAINT "match_event_related_player_fk" FOREIGN KEY ("group_id","related_player_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "match_event_match_idx" ON "match_event" USING btree ("match_id","minute_s");--> statement-breakpoint
CREATE INDEX "match_event_session_idx" ON "match_event" USING btree ("group_id","session_id");--> statement-breakpoint
CREATE INDEX "match_event_player_idx" ON "match_event" USING btree ("group_id","player_id");--> statement-breakpoint
CREATE INDEX "match_event_created_by_idx" ON "match_event" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "match_event_voided_by_idx" ON "match_event" USING btree ("voided_by");