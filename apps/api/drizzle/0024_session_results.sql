CREATE TABLE "session_elo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"elo_before" integer NOT NULL,
	"delta" double precision NOT NULL,
	"elo_after" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_elo_session_id_player_id_unique" UNIQUE("session_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "session_standing" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"points" integer NOT NULL,
	"wins" integer NOT NULL,
	"draws" integer NOT NULL,
	"losses" integer NOT NULL,
	"goals_for" integer NOT NULL,
	"goals_against" integer NOT NULL,
	"is_champion" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_standing_session_id_team_id_unique" UNIQUE("session_id","team_id"),
	CONSTRAINT "session_standing_position_min" CHECK ("session_standing"."position" >= 1),
	CONSTRAINT "session_standing_counts_min" CHECK (least("session_standing"."points", "session_standing"."wins", "session_standing"."draws", "session_standing"."losses", "session_standing"."goals_for", "session_standing"."goals_against") >= 0)
);
--> statement-breakpoint
ALTER TABLE "session_elo" ADD CONSTRAINT "session_elo_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_elo" ADD CONSTRAINT "session_elo_session_fk" FOREIGN KEY ("group_id","session_id") REFERENCES "public"."game_session"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_elo" ADD CONSTRAINT "session_elo_player_fk" FOREIGN KEY ("group_id","player_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_standing" ADD CONSTRAINT "session_standing_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_standing" ADD CONSTRAINT "session_standing_session_fk" FOREIGN KEY ("group_id","session_id") REFERENCES "public"."game_session"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_standing" ADD CONSTRAINT "session_standing_team_fk" FOREIGN KEY ("group_id","session_id","team_id") REFERENCES "public"."team"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "session_elo_player_idx" ON "session_elo" USING btree ("group_id","player_id");