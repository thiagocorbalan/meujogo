import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const MIGRATIONS = path.resolve(import.meta.dirname, "../../drizzle")

const LOCK = {
  message:
    "create function public.refuse_admin_audit_log_change() returns trigger " +
    "language plpgsql as $$ begin raise exception 'o log não pode ser alterado'; end; $$;",
  trigger:
    "create trigger admin_audit_log_insert_only " +
    "before update or delete or truncate on public.admin_audit_log " +
    "for each statement execute function public.refuse_admin_audit_log_change();",
  always:
    "alter table public.admin_audit_log enable always trigger admin_audit_log_insert_only;",
}

const TOUCHES_THE_LOCK =
  /refuse_admin_audit_log_change|admin_audit_log_insert_only|\badmin_audit_log\b.*\btrigger\b|\bdrop table\b.*\badmin_audit_log\b|\bdrop schema\b/

function normalized(sql: string): string {
  return sql
    .replace(/--.*$/gm, "")
    .replaceAll('"', "")
    .replace(/\s+/g, " ")
    .toLowerCase()
}

/** drizzle-kit does not know triggers, so only the SQL tells whether the lock is there. */
function problemsOf(migrations: string): string[] {
  const sql = normalized(migrations)
  const missing = Object.entries(LOCK)
    .filter(([, statement]) => !sql.includes(statement))
    .map(([name]) => `missing ${name}`)
  const others = Object.values(LOCK).reduce(
    (rest, statement) => rest.replace(statement, () => ""),
    sql
  )
  const undone = others
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => TOUCHES_THE_LOCK.test(statement))
  return [...missing, ...undone]
}

const migrations = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync(path.join(MIGRATIONS, name), "utf8"))
  .join("\n")

describe("the lock of the admin audit log (RN-192)", () => {
  it("is in the migrations, and none of them undoes it", () => {
    expect(problemsOf(migrations)).toEqual([])
  })

  it.each([
    ["UPDATE OR ", ""],
    ["DELETE OR ", ""],
    [" OR TRUNCATE", ""],
    ["FOR EACH STATEMENT", "FOR EACH ROW"],
    ["ENABLE ALWAYS TRIGGER", "ENABLE TRIGGER"],
    ["o log não pode ser alterado", "não"],
    ["RAISE EXCEPTION", "RAISE NOTICE"],
    ["CREATE TRIGGER", "-- CREATE TRIGGER"],
  ])("would be missed with %j turned into %j", (text, replacement) => {
    const [before, lock = ""] = migrations.split(/(?=CREATE FUNCTION)/)
    expect(lock).toContain(text)

    expect(
      problemsOf(`${before ?? ""}${lock.replace(text, replacement)}`)
    ).not.toEqual([])
  })

  it.each([
    `DROP TRIGGER "admin_audit_log_insert_only" ON "admin_audit_log";`,
    `drop trigger if exists admin_audit_log_insert_only on public.admin_audit_log`,
    `ALTER TABLE "admin_audit_log" DISABLE TRIGGER "admin_audit_log_insert_only";`,
    `ALTER TABLE admin_audit_log\n\tDISABLE TRIGGER ALL;`,
    `ALTER TABLE admin_audit_log DISABLE TRIGGER USER;`,
    `ALTER TABLE admin_audit_log ENABLE REPLICA TRIGGER admin_audit_log_insert_only;`,
    `DROP FUNCTION refuse_admin_audit_log_change CASCADE;`,
    `CREATE OR REPLACE FUNCTION refuse_admin_audit_log_change() RETURNS trigger AS $$ BEGIN RETURN NULL; END; $$ LANGUAGE plpgsql;`,
    `DROP TABLE "admin_audit_log" CASCADE;`,
  ])("would be undone by a later %s", (statement) => {
    expect(problemsOf(`${migrations}\n${statement}`)).toHaveLength(1)
  })

  it("lets a later migration change the table without touching it", () => {
    const later = `ALTER TABLE "admin_audit_log" ADD COLUMN "note" text;
      CREATE INDEX "x" ON "admin_audit_log" ("actor_id");`

    expect(problemsOf(`${migrations}\n${later}`)).toEqual([])
  })
})
