import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import { DrizzleAdminAuditLog } from "./drizzle-admin-audit-log.js"

function logAnswering(rows: unknown[][] = []) {
  const queries: { text: string; params: unknown[] }[] = []
  const query = async ({ text }: { text: string }, params: unknown[]) => {
    queries.push({ text, params })
    return { rows }
  }
  const db = drizzle({
    client: { query } as unknown as Pool,
    schema,
    casing: DATABASE_CASING,
  })
  return { log: new DrizzleAdminAuditLog(db), queries }
}

const ENTRY = {
  author: { userId: "founder", ip: "203.0.113.7" },
  action: "group.suspend",
  target: { type: "group", id: "group_1" },
}

describe("DrizzleAdminAuditLog.record (RN-192)", () => {
  it("inserts the line with the hour of the database", async () => {
    const { log, queries } = logAnswering()

    await log.record({ ...ENTRY, reason: "Ofensas", data: { members: 12 } })

    expect(queries).toEqual([
      {
        text:
          `insert into "admin_audit_log" ("id", "actor_id", "action", "target_type", "target_id", "reason", "data", "ip", "created_at") ` +
          `values (default, $1, $2, $3, $4, $5, $6, $7, default)`,
        params: [
          "founder",
          "group.suspend",
          "group",
          "group_1",
          "Ofensas",
          '{"members":12}',
          "203.0.113.7",
        ],
      },
    ])
  })

  it("has no reason and empty data when none is given", async () => {
    const { log, queries } = logAnswering()

    await log.record(ENTRY)

    expect(queries[0]?.text).toContain("$4, default, $5")
    expect(queries[0]?.params).toEqual([
      "founder",
      "group.suspend",
      "group",
      "group_1",
      "{}",
      "203.0.113.7",
    ])
  })
})

describe("DrizzleAdminAuditLog.list", () => {
  const SELECT =
    `select "id", "actor_id", "action", "target_type", "target_id", "reason", "data", "ip", "created_at" ` +
    `from "admin_audit_log"`
  const NEWEST_FIRST = `order by "admin_audit_log"."created_at" desc, "admin_audit_log"."id" desc`

  it("reads from the newest, and the id decides a tie", async () => {
    const { log, queries } = logAnswering([
      [
        "line_1",
        "founder",
        "admin.ping",
        "platform",
        "ping",
        null,
        {},
        "::1",
        "2026-12-27 12:00:00+00",
      ],
    ])

    await expect(log.list({ offset: 50, limit: 51 })).resolves.toEqual([
      {
        id: "line_1",
        actorId: "founder",
        action: "admin.ping",
        targetType: "platform",
        targetId: "ping",
        reason: null,
        data: {},
        ip: "::1",
        createdAt: new Date("2026-12-27T12:00:00Z"),
      },
    ])
    expect(queries).toEqual([
      {
        text: `${SELECT} ${NEWEST_FIRST} limit $1 offset $2`,
        params: [51, 50],
      },
    ])
  })

  it("filters by the type, and by the id with it", async () => {
    const { log, queries } = logAnswering()
    const page = { offset: 0, limit: 51 }

    await log.list({ ...page, targetType: "group" })
    await log.list({ ...page, targetType: "group", targetId: "g1" })

    expect(queries.map(({ text }) => text)).toEqual([
      `${SELECT} where "admin_audit_log"."target_type" = $1 ${NEWEST_FIRST} limit $2`,
      `${SELECT} where ("admin_audit_log"."target_type" = $1 and "admin_audit_log"."target_id" = $2) ${NEWEST_FIRST} limit $3`,
    ])
    expect(queries.map(({ params }) => params)).toEqual([
      ["group", 51],
      ["group", "g1", 51],
    ])
  })
})
