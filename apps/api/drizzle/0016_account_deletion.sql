ALTER TABLE "group" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "player" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "group_audit_log_actor_id_idx" ON "group_audit_log" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "group_audit_log_data_user_id_idx" ON "group_audit_log" USING btree (("data" ->> 'userId'));--> statement-breakpoint
ALTER TABLE "player" ADD CONSTRAINT "player_removed_is_empty" CHECK ("player"."removed_at" is null or (num_nonnulls("player"."user_id", "player"."nickname", "player"."avatar_key") = 0 and "player"."status" = 'inactive'));