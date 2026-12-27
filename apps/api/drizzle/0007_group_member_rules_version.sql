ALTER TABLE "group_member" ADD COLUMN "rules_seen_version" integer;--> statement-breakpoint
ALTER TABLE "group_member" ADD CONSTRAINT "group_member_group_id_id_unique" UNIQUE("group_id","id");