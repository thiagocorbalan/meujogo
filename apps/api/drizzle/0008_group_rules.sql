CREATE TABLE "group_rules" (
	"group_id" uuid PRIMARY KEY NOT NULL,
	"content_md" text NOT NULL,
	"version" integer NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "group_rules_version_positive" CHECK ("group_rules"."version" >= 1),
	CONSTRAINT "group_rules_content_md_length" CHECK (char_length("group_rules"."content_md") <= 20000)
);
--> statement-breakpoint
CREATE TABLE "rules_ack" (
	"group_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"accepted_at" timestamp with time zone NOT NULL,
	CONSTRAINT "rules_ack_pk" PRIMARY KEY("member_id","version"),
	CONSTRAINT "rules_ack_version_positive" CHECK ("rules_ack"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "group_rules" ADD CONSTRAINT "group_rules_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_rules" ADD CONSTRAINT "group_rules_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rules_ack" ADD CONSTRAINT "rules_ack_group_id_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rules_ack" ADD CONSTRAINT "rules_ack_member_fk" FOREIGN KEY ("group_id","member_id") REFERENCES "public"."group_member"("group_id","id") ON DELETE cascade ON UPDATE no action;