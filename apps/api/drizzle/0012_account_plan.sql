CREATE TABLE "account_limit" (
	"user_id" text PRIMARY KEY NOT NULL,
	"max_groups_owned" integer NOT NULL,
	CONSTRAINT "account_limit_max_groups_owned_not_negative" CHECK ("account_limit"."max_groups_owned" >= 0)
);
--> statement-breakpoint
CREATE TABLE "pro_waitlist" (
	"user_id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account_limit" ADD CONSTRAINT "account_limit_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pro_waitlist" ADD CONSTRAINT "pro_waitlist_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;