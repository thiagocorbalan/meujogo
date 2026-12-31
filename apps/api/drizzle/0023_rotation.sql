CREATE TABLE "rotation_move" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"match_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"player_in_id" uuid NOT NULL,
	"player_out_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rotation_move_match_id_player_in_id_unique" UNIQUE("match_id","player_in_id"),
	CONSTRAINT "rotation_move_match_id_player_out_id_unique" UNIQUE("match_id","player_out_id"),
	CONSTRAINT "rotation_move_players_are_different" CHECK ("rotation_move"."player_in_id" <> "rotation_move"."player_out_id")
);
--> statement-breakpoint
ALTER TABLE "match" ADD COLUMN "queue_team_id" uuid;--> statement-breakpoint
ALTER TABLE "match" ADD COLUMN "ended_by" text;--> statement-breakpoint
ALTER TABLE "team" ADD COLUMN "matches_before_creation" integer;--> statement-breakpoint
ALTER TABLE "rotation_move" ADD CONSTRAINT "rotation_move_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rotation_move" ADD CONSTRAINT "rotation_move_match_fk" FOREIGN KEY ("group_id","session_id","match_id") REFERENCES "public"."match"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rotation_move" ADD CONSTRAINT "rotation_move_team_fk" FOREIGN KEY ("group_id","session_id","team_id") REFERENCES "public"."team"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rotation_move" ADD CONSTRAINT "rotation_move_player_in_fk" FOREIGN KEY ("group_id","player_in_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rotation_move" ADD CONSTRAINT "rotation_move_player_out_fk" FOREIGN KEY ("group_id","player_out_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rotation_move_player_in_idx" ON "rotation_move" USING btree ("group_id","player_in_id");--> statement-breakpoint
CREATE INDEX "rotation_move_player_out_idx" ON "rotation_move" USING btree ("group_id","player_out_id");--> statement-breakpoint
ALTER TABLE "match" ADD CONSTRAINT "match_ended_by_user_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "match_ended_by_idx" ON "match" USING btree ("ended_by");--> statement-breakpoint
ALTER TABLE "match" ADD CONSTRAINT "match_queue_team_played" CHECK ("match"."queue_team_id" in ("match"."team_a_id", "match"."team_b_id"));--> statement-breakpoint
ALTER TABLE "match" ADD CONSTRAINT "match_ended_by_has_end" CHECK ("match"."ended_by" is null or "match"."ended_at" is not null);--> statement-breakpoint
ALTER TABLE "team" ADD CONSTRAINT "team_matches_before_creation_min" CHECK ("team"."matches_before_creation" >= 0);