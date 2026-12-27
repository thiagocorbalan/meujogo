CREATE TABLE "invite" (
	"group_id" uuid PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_by" text,
	CONSTRAINT "invite_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "group_member" ADD COLUMN "requested_player_id" uuid;--> statement-breakpoint
ALTER TABLE "group_member" ADD COLUMN "requested_name" text;--> statement-breakpoint
ALTER TABLE "group_member" ADD COLUMN "requested_position" "player_position";--> statement-breakpoint
ALTER TABLE "invite" ADD CONSTRAINT "invite_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invite" ADD CONSTRAINT "invite_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_member" ADD CONSTRAINT "group_member_requested_player_fk" FOREIGN KEY ("group_id","requested_player_id") REFERENCES "public"."player"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "group_member_requested_player_idx" ON "group_member" USING btree ("requested_player_id") WHERE "group_member"."requested_player_id" is not null;--> statement-breakpoint
ALTER TABLE "group_member" ADD CONSTRAINT "group_member_requested_choice" CHECK (case
        when "group_member"."status" <> 'pending'
          then num_nonnulls("group_member"."requested_player_id", "group_member"."requested_name", "group_member"."requested_position") = 0
        when "group_member"."requested_player_id" is null
          then num_nonnulls("group_member"."requested_name", "group_member"."requested_position") = 2
        else num_nonnulls("group_member"."requested_name", "group_member"."requested_position") = 0
      end);