CREATE TYPE "public"."attendance_status" AS ENUM('confirmed', 'queued', 'injured', 'declined');--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"status" "attendance_status" NOT NULL,
	"queue_position" integer,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_session_id_player_id_unique" UNIQUE("session_id","player_id"),
	CONSTRAINT "attendance_only_queued_has_position" CHECK (("attendance"."status" = 'queued') = ("attendance"."queue_position" is not null)),
	CONSTRAINT "attendance_queue_position_min" CHECK ("attendance"."queue_position" >= 1)
);
--> statement-breakpoint
CREATE TABLE "player_injury" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"session_id" uuid,
	"injured_at" timestamp with time zone NOT NULL,
	"released_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"name" text NOT NULL,
	"color_name" text NOT NULL,
	"color_hex" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_group_id_session_id_id_unique" UNIQUE("group_id","session_id","id"),
	CONSTRAINT "team_session_id_color_hex_unique" UNIQUE("session_id","color_hex"),
	CONSTRAINT "team_session_id_position_unique" UNIQUE("session_id","position"),
	CONSTRAINT "team_color_hex_format" CHECK ("team"."color_hex" ~ '^#[0-9A-F]{6}$')
);
--> statement-breakpoint
CREATE TABLE "team_player" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"joined_at" timestamp with time zone NOT NULL,
	"left_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_session_fk" FOREIGN KEY ("group_id","session_id") REFERENCES "public"."game_session"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_player_fk" FOREIGN KEY ("group_id","player_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_injury" ADD CONSTRAINT "player_injury_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_injury" ADD CONSTRAINT "player_injury_player_fk" FOREIGN KEY ("group_id","player_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_injury" ADD CONSTRAINT "player_injury_session_fk" FOREIGN KEY ("group_id","session_id") REFERENCES "public"."game_session"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team" ADD CONSTRAINT "team_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team" ADD CONSTRAINT "team_session_fk" FOREIGN KEY ("group_id","session_id") REFERENCES "public"."game_session"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_player" ADD CONSTRAINT "team_player_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_player" ADD CONSTRAINT "team_player_team_fk" FOREIGN KEY ("group_id","session_id","team_id") REFERENCES "public"."team"("group_id","session_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_player" ADD CONSTRAINT "team_player_player_fk" FOREIGN KEY ("group_id","player_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_queue_position_idx" ON "attendance" USING btree ("session_id","queue_position") WHERE "attendance"."queue_position" is not null;--> statement-breakpoint
CREATE INDEX "attendance_player_idx" ON "attendance" USING btree ("group_id","player_id");--> statement-breakpoint
CREATE INDEX "attendance_updated_by_idx" ON "attendance" USING btree ("updated_by");--> statement-breakpoint
CREATE UNIQUE INDEX "player_injury_single_open_idx" ON "player_injury" USING btree ("player_id") WHERE "player_injury"."released_at" is null;--> statement-breakpoint
CREATE INDEX "player_injury_player_idx" ON "player_injury" USING btree ("group_id","player_id");--> statement-breakpoint
CREATE UNIQUE INDEX "team_player_single_open_idx" ON "team_player" USING btree ("session_id","player_id") WHERE "team_player"."left_at" is null;--> statement-breakpoint
CREATE INDEX "team_player_team_idx" ON "team_player" USING btree ("group_id","session_id","team_id");--> statement-breakpoint
CREATE INDEX "team_player_player_idx" ON "team_player" USING btree ("group_id","player_id");