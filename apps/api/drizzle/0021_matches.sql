CREATE TYPE "public"."match_role" AS ENUM('outfield', 'goalkeeper');--> statement-breakpoint
CREATE TYPE "public"."match_status" AS ENUM('in_progress', 'awaiting_tiebreak', 'finished');--> statement-breakpoint
CREATE TABLE "match" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"team_a_id" uuid NOT NULL,
	"team_b_id" uuid NOT NULL,
	"status" "match_status" NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"advancing_team_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_group_id_id_unique" UNIQUE("group_id","id"),
	CONSTRAINT "match_group_id_session_id_id_unique" UNIQUE("group_id","session_id","id"),
	CONSTRAINT "match_session_id_number_unique" UNIQUE("session_id","number"),
	CONSTRAINT "match_number_min" CHECK ("match"."number" >= 1),
	CONSTRAINT "match_different_teams" CHECK ("match"."team_a_id" <> "match"."team_b_id"),
	CONSTRAINT "match_advancing_team_played" CHECK ("match"."advancing_team_id" in ("match"."team_a_id", "match"."team_b_id")),
	CONSTRAINT "match_only_in_progress_has_no_end" CHECK (("match"."status" = 'in_progress') = ("match"."ended_at" is null)),
	CONSTRAINT "match_ends_after_start" CHECK ("match"."ended_at" >= "match"."started_at")
);
--> statement-breakpoint
CREATE TABLE "match_pause" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"match_id" uuid NOT NULL,
	"client_event_id" uuid NOT NULL,
	"paused_at" timestamp with time zone NOT NULL,
	"resumed_at" timestamp with time zone,
	"resume_received_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_pause_match_id_client_event_id_unique" UNIQUE("match_id","client_event_id"),
	CONSTRAINT "match_pause_resumes_after_pause" CHECK ("match_pause"."resumed_at" >= "match_pause"."paused_at"),
	CONSTRAINT "match_pause_resume_has_arrival" CHECK (("match_pause"."resumed_at" is null) = ("match_pause"."resume_received_at" is null)),
	CONSTRAINT "match_pause_arrives_after_resume" CHECK ("match_pause"."resume_received_at" >= "match_pause"."resumed_at")
);
--> statement-breakpoint
CREATE TABLE "match_player" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"match_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"role" "match_role" NOT NULL,
	"entered_at_s" integer NOT NULL,
	"left_at_s" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_player_entered_at_min" CHECK ("match_player"."entered_at_s" >= 0),
	CONSTRAINT "match_player_leaves_after_entering" CHECK ("match_player"."left_at_s" >= "match_player"."entered_at_s")
);
--> statement-breakpoint
ALTER TABLE "match" ADD CONSTRAINT "match_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match" ADD CONSTRAINT "match_session_fk" FOREIGN KEY ("group_id","session_id") REFERENCES "public"."game_session"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match" ADD CONSTRAINT "match_team_a_fk" FOREIGN KEY ("group_id","session_id","team_a_id") REFERENCES "public"."team"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match" ADD CONSTRAINT "match_team_b_fk" FOREIGN KEY ("group_id","session_id","team_b_id") REFERENCES "public"."team"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_pause" ADD CONSTRAINT "match_pause_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_pause" ADD CONSTRAINT "match_pause_match_fk" FOREIGN KEY ("group_id","match_id") REFERENCES "public"."match"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_player" ADD CONSTRAINT "match_player_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_player" ADD CONSTRAINT "match_player_match_fk" FOREIGN KEY ("group_id","session_id","match_id") REFERENCES "public"."match"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_player" ADD CONSTRAINT "match_player_team_fk" FOREIGN KEY ("group_id","session_id","team_id") REFERENCES "public"."team"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_player" ADD CONSTRAINT "match_player_player_fk" FOREIGN KEY ("group_id","player_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "match_single_open_idx" ON "match" USING btree ("session_id") WHERE "match"."status" <> 'finished';--> statement-breakpoint
CREATE UNIQUE INDEX "match_pause_single_open_idx" ON "match_pause" USING btree ("match_id") WHERE "match_pause"."resumed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "match_player_single_open_idx" ON "match_player" USING btree ("match_id","player_id") WHERE "match_player"."left_at_s" is null;--> statement-breakpoint
CREATE INDEX "match_player_match_idx" ON "match_player" USING btree ("group_id","session_id","match_id");--> statement-breakpoint
CREATE INDEX "match_player_player_idx" ON "match_player" USING btree ("group_id","player_id");