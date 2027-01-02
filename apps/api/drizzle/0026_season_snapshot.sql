CREATE TABLE "season_snapshot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"season_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"position" integer,
	"position_with_guests" integer,
	"is_champion" boolean NOT NULL,
	"points" integer NOT NULL,
	"games_played" integer NOT NULL,
	"wins" integer NOT NULL,
	"draws" integer NOT NULL,
	"losses" integer NOT NULL,
	"goals" integer NOT NULL,
	"assists" integer NOT NULL,
	"elo" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "season_snapshot_season_id_player_id_unique" UNIQUE("season_id","player_id"),
	CONSTRAINT "season_snapshot_position_min" CHECK ("season_snapshot"."position" >= 1),
	CONSTRAINT "season_snapshot_position_with_guests_min" CHECK ("season_snapshot"."position_with_guests" >= 1),
	CONSTRAINT "season_snapshot_listed_with_guests" CHECK ("season_snapshot"."position" is null or "season_snapshot"."position_with_guests" is not null),
	CONSTRAINT "season_snapshot_champion_first" CHECK (not "season_snapshot"."is_champion" or "season_snapshot"."position" is not distinct from 1),
	CONSTRAINT "season_snapshot_counts_min" CHECK (least("season_snapshot"."points", "season_snapshot"."games_played", "season_snapshot"."wins", "season_snapshot"."draws", "season_snapshot"."losses", "season_snapshot"."goals", "season_snapshot"."assists") >= 0)
);
--> statement-breakpoint
ALTER TABLE "season_snapshot" ADD CONSTRAINT "season_snapshot_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_snapshot" ADD CONSTRAINT "season_snapshot_season_fk" FOREIGN KEY ("group_id","season_id") REFERENCES "public"."season"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_snapshot" ADD CONSTRAINT "season_snapshot_player_fk" FOREIGN KEY ("group_id","player_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "season_snapshot_player_idx" ON "season_snapshot" USING btree ("group_id","player_id");