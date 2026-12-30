CREATE TYPE "public"."game_session_status" AS ENUM('preparing', 'drawn', 'in_progress', 'closed', 'canceled', 'voided');--> statement-breakpoint
CREATE TABLE "game_session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"season_id" uuid NOT NULL,
	"venue_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"status" "game_session_status" NOT NULL,
	"planned_matches" integer NOT NULL,
	"field_players_per_team" integer NOT NULL,
	"max_teams" integer NOT NULL,
	"session_duration_min" integer NOT NULL,
	"match_duration_min" integer NOT NULL,
	"changeover_enabled" boolean NOT NULL,
	"changeover_min" integer NOT NULL,
	"goalkeeper_mode" "goalkeeper_mode" NOT NULL,
	"rotation_mode" "rotation_mode" NOT NULL,
	"leftover_policy" "leftover_policy" NOT NULL,
	"assists_enabled" boolean NOT NULL,
	"draw_mode" "draw_mode" NOT NULL,
	"elo_k_factor" integer NOT NULL,
	"canceled_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"voided_at" timestamp with time zone,
	"voided_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_session_group_id_id_unique" UNIQUE("group_id","id"),
	CONSTRAINT "game_session_planned_matches_min" CHECK ("game_session"."planned_matches" >= 1)
);
--> statement-breakpoint
ALTER TABLE "game_session" ADD CONSTRAINT "game_session_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_session" ADD CONSTRAINT "game_session_voided_by_user_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_session" ADD CONSTRAINT "game_session_season_fk" FOREIGN KEY ("group_id","season_id") REFERENCES "public"."season"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_session" ADD CONSTRAINT "game_session_venue_fk" FOREIGN KEY ("group_id","venue_id") REFERENCES "public"."venue"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "game_session_starts_at_idx" ON "game_session" USING btree ("group_id","starts_at") WHERE "game_session"."status" <> 'canceled';--> statement-breakpoint
CREATE UNIQUE INDEX "game_session_single_in_progress_idx" ON "game_session" USING btree ("group_id") WHERE "game_session"."status" = 'in_progress';--> statement-breakpoint
CREATE INDEX "game_session_voided_by_idx" ON "game_session" USING btree ("voided_by");