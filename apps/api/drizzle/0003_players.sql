CREATE TYPE "public"."player_field_position" AS ENUM('defense', 'midfield', 'attack');--> statement-breakpoint
CREATE TYPE "public"."player_pace" AS ENUM('slow', 'medium', 'fast');--> statement-breakpoint
CREATE TYPE "public"."player_position" AS ENUM('outfield', 'goalkeeper');--> statement-breakpoint
CREATE TYPE "public"."player_skill" AS ENUM('low', 'medium', 'high');--> statement-breakpoint
CREATE TYPE "public"."player_status" AS ENUM('active', 'injured', 'inactive');--> statement-breakpoint
CREATE TYPE "public"."player_type" AS ENUM('regular', 'guest');--> statement-breakpoint
CREATE TABLE "player" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"user_id" text,
	"name" text NOT NULL,
	"nickname" text,
	"position" "player_position" NOT NULL,
	"type" "player_type" NOT NULL,
	"status" "player_status" NOT NULL,
	"elo" integer NOT NULL,
	"skill" "player_skill" NOT NULL,
	"field_position" "player_field_position" NOT NULL,
	"pace" "player_pace" NOT NULL,
	"attributes_rated_at" timestamp with time zone,
	"avatar_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "player_group_id_user_id_unique" UNIQUE("group_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "player" ADD CONSTRAINT "player_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player" ADD CONSTRAINT "player_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "player_group_id_status_idx" ON "player" USING btree ("group_id","status");