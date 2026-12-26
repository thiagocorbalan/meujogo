CREATE TYPE "public"."draw_mode" AS ENUM('random', 'balanced');--> statement-breakpoint
CREATE TYPE "public"."goalkeeper_mode" AS ENUM('fixed', 'per_team', 'none');--> statement-breakpoint
CREATE TYPE "public"."group_plan" AS ENUM('free');--> statement-breakpoint
CREATE TYPE "public"."group_role" AS ENUM('owner', 'admin', 'moderator', 'player');--> statement-breakpoint
CREATE TYPE "public"."leftover_policy" AS ENUM('rotate_loser', 'substitution_only', 'distribute');--> statement-breakpoint
CREATE TYPE "public"."member_status" AS ENUM('active', 'pending', 'declined');--> statement-breakpoint
CREATE TYPE "public"."rotation_mode" AS ENUM('two_in_a_row', 'winner_stays');--> statement-breakpoint
CREATE TYPE "public"."season_status" AS ENUM('open', 'closed');--> statement-breakpoint
CREATE TABLE "group" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"plan" "group_plan" NOT NULL,
	"show_ads" boolean NOT NULL,
	"history_months" integer,
	"max_players" integer,
	"suspended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "group_member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" "group_role" NOT NULL,
	"status" "member_status" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_member_group_id_user_id_unique" UNIQUE("group_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "group_settings" (
	"group_id" uuid PRIMARY KEY NOT NULL,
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
	"initial_elo" integer NOT NULL,
	"requires_approval" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_settings_field_players_per_team_range" CHECK ("group_settings"."field_players_per_team" between 3 and 11),
	CONSTRAINT "group_settings_max_teams_range" CHECK ("group_settings"."max_teams" between 2 and 6),
	CONSTRAINT "group_settings_session_duration_min_range" CHECK ("group_settings"."session_duration_min" between 20 and 300),
	CONSTRAINT "group_settings_match_duration_min_range" CHECK ("group_settings"."match_duration_min" between 3 and 60),
	CONSTRAINT "group_settings_changeover_min_range" CHECK ("group_settings"."changeover_min" between 0 and 10),
	CONSTRAINT "group_settings_elo_k_factor_range" CHECK ("group_settings"."elo_k_factor" between 8 and 64)
);
--> statement-breakpoint
CREATE TABLE "season" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"name" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"status" "season_status" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "group_member" ADD CONSTRAINT "group_member_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_member" ADD CONSTRAINT "group_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_settings" ADD CONSTRAINT "group_settings_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season" ADD CONSTRAINT "season_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "group_member_single_owner_idx" ON "group_member" USING btree ("group_id") WHERE "group_member"."role" = 'owner';--> statement-breakpoint
CREATE INDEX "group_member_user_id_idx" ON "group_member" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "season_single_open_idx" ON "season" USING btree ("group_id") WHERE "season"."status" = 'open';