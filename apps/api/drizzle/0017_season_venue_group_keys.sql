ALTER TABLE "season" ADD CONSTRAINT "season_group_id_id_unique" UNIQUE("group_id","id");--> statement-breakpoint
ALTER TABLE "venue" ADD CONSTRAINT "venue_group_id_id_unique" UNIQUE("group_id","id");