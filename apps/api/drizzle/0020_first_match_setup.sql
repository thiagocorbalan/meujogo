CREATE TYPE "public"."field_side" AS ENUM('a', 'b');--> statement-breakpoint
CREATE TABLE "session_goalkeeper" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"side" "field_side",
	"team_id" uuid,
	"player_id" uuid NOT NULL,
	"replacement_player_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_goalkeeper_session_id_side_unique" UNIQUE("session_id","side"),
	CONSTRAINT "session_goalkeeper_session_id_team_id_unique" UNIQUE("session_id","team_id"),
	CONSTRAINT "session_goalkeeper_session_id_player_id_unique" UNIQUE("session_id","player_id"),
	CONSTRAINT "session_goalkeeper_side_or_team" CHECK (num_nonnulls("session_goalkeeper"."side", "session_goalkeeper"."team_id") = 1),
	CONSTRAINT "session_goalkeeper_replacement_is_another" CHECK ("session_goalkeeper"."replacement_player_id" <> "session_goalkeeper"."player_id")
);
--> statement-breakpoint
ALTER TABLE "game_session" ADD COLUMN "first_team_a_id" uuid;--> statement-breakpoint
ALTER TABLE "game_session" ADD COLUMN "first_team_b_id" uuid;--> statement-breakpoint
ALTER TABLE "session_goalkeeper" ADD CONSTRAINT "session_goalkeeper_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_goalkeeper" ADD CONSTRAINT "session_goalkeeper_session_fk" FOREIGN KEY ("group_id","session_id") REFERENCES "public"."game_session"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_goalkeeper" ADD CONSTRAINT "session_goalkeeper_team_fk" FOREIGN KEY ("group_id","session_id","team_id") REFERENCES "public"."team"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_goalkeeper" ADD CONSTRAINT "session_goalkeeper_player_fk" FOREIGN KEY ("group_id","player_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_goalkeeper" ADD CONSTRAINT "session_goalkeeper_replacement_fk" FOREIGN KEY ("group_id","replacement_player_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "session_goalkeeper_player_idx" ON "session_goalkeeper" USING btree ("group_id","player_id");--> statement-breakpoint
CREATE INDEX "session_goalkeeper_replacement_idx" ON "session_goalkeeper" USING btree ("group_id","replacement_player_id");--> statement-breakpoint
ALTER TABLE "game_session" ADD CONSTRAINT "game_session_first_team_a_fk" FOREIGN KEY ("group_id","id","first_team_a_id") REFERENCES "public"."team"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_session" ADD CONSTRAINT "game_session_first_team_b_fk" FOREIGN KEY ("group_id","id","first_team_b_id") REFERENCES "public"."team"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_session" ADD CONSTRAINT "game_session_first_teams" CHECK (("game_session"."first_team_a_id" is null) = ("game_session"."first_team_b_id" is null) and "game_session"."first_team_a_id" <> "game_session"."first_team_b_id");