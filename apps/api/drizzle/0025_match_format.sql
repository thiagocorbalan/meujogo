CREATE TYPE "public"."match_format" AS ENUM('short', 'single');--> statement-breakpoint
ALTER TABLE "game_session" ADD COLUMN "match_format" "match_format" DEFAULT 'short' NOT NULL;--> statement-breakpoint
ALTER TABLE "game_session" ADD CONSTRAINT "game_session_single_match" CHECK ("game_session"."match_format" <> 'single' or "game_session"."planned_matches" = 1);