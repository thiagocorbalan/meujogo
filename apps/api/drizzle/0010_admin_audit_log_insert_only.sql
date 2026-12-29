CREATE FUNCTION "public"."refuse_admin_audit_log_change"() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	RAISE EXCEPTION 'o log não pode ser alterado';
END;
$$;
--> statement-breakpoint
-- Per statement, it also refuses TRUNCATE and a change to an empty table.
CREATE TRIGGER "admin_audit_log_insert_only"
BEFORE UPDATE OR DELETE OR TRUNCATE ON "public"."admin_audit_log"
FOR EACH STATEMENT
EXECUTE FUNCTION "public"."refuse_admin_audit_log_change"();
--> statement-breakpoint
-- ALWAYS keeps it firing with session_replication_role = replica.
ALTER TABLE "public"."admin_audit_log" ENABLE ALWAYS TRIGGER "admin_audit_log_insert_only";
