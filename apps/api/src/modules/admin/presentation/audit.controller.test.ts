import type { INestApplication } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import { adminAuditPageSchema, apiErrorSchema } from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { ADMIN_THROTTLERS } from "../../../http/admin-throttler.guard.js"
import { DomainErrorFilter } from "../../../http/domain-error.filter.js"
import { ADMIN_AUDIT } from "../../../kernel/admin-audit.js"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { AUTHORIZE_SUPERADMIN } from "../../../kernel/superadmin-access.js"
import { TRANSACTION_RUNNER } from "../../../kernel/transaction-runner.js"
import { UnexpectedErrorFilter } from "../../../unexpected-error.filter.js"
import { ListAdminAudit } from "../application/list-admin-audit.js"
import type {
  AdminAuditLine,
  AdminAuditSlice,
} from "../application/ports/admin-audit-reader.js"
import { AuditController } from "./audit.controller.js"

const LINE: AdminAuditLine = {
  id: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
  actorId: "founder",
  action: "group.suspend",
  targetType: "group",
  targetId: "g1",
  reason: "Ofensas",
  data: { members: 12 },
  ip: "203.0.113.7",
  createdAt: new Date("2026-12-27T12:00:00Z"),
}

let isSuperadmin: boolean
let recorded: unknown[]
let slices: AdminAuditSlice[]
let app: INestApplication
let url: string

beforeEach(async () => {
  isSuperadmin = true
  recorded = []
  slices = []
  const reader = {
    async list(slice: AdminAuditSlice) {
      slices.push(slice)
      return [LINE]
    },
  }
  const moduleRef = await Test.createTestingModule({
    imports: [ThrottlerModule.forRoot(ADMIN_THROTTLERS)],
    controllers: [AuditController],
    providers: [
      { provide: ListAdminAudit, useValue: new ListAdminAudit(reader) },
      {
        provide: AUTHORIZE_SUPERADMIN,
        useValue: {
          execute: async () => {
            if (!isSuperadmin) throw new NotFoundError()
            return { user: { id: "founder" }, hasRecentSignIn: false }
          },
        },
      },
      {
        provide: ADMIN_AUDIT,
        useValue: { record: async (entry: unknown) => recorded.push(entry) },
      },
      { provide: TRANSACTION_RUNNER, useValue: {} },
      { provide: ConfigService, useValue: { get: () => [] } },
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      { provide: APP_FILTER, useFactory: () => new DomainErrorFilter() },
    ],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterEach(async () => {
  await app.close()
})

async function send(query = "", method = "GET") {
  const response = await fetch(`${url}/admin/audit${query}`, { method })
  return { status: response.status, text: await response.text() }
}

describe("GET /admin/audit (RN-192)", () => {
  it("answers the contract, without a line for the reading", async () => {
    const { status, text } = await send()

    expect(status).toBe(200)
    const body: unknown = JSON.parse(text)
    expect(adminAuditPageSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      entries: [{ ...LINE, createdAt: "2026-12-27T12:00:00.000Z" }],
      page: 1,
      hasMore: false,
    })
    expect(recorded).toEqual([])
  })

  it("filters by target and page", async () => {
    await send("?targetType=group&targetId=g1&page=3")

    expect(slices).toEqual([
      { targetType: "group", targetId: "g1", offset: 100, limit: 51 },
    ])
  })

  it.each([
    ["?targetId=g1", "targetType"],
    ["?targetType=%00", "targetType"],
    ["?targetType=group&targetId=a%00", "targetId"],
    ["?targetType=group&targetId=a%0D%0Ab", "targetId"],
    [`?targetType=group&targetId=${"a".repeat(5000)}`, "targetId"],
    ["?targetType=group&targetType=account", "targetType"],
    ["?targetType=group&targetId=a&targetId=b", "targetId"],
    ["?page=1&page=2", "page"],
    ["?page=99999999999999999999", "page"],
    ["?page=-1", "page"],
    ["?page=", "page"],
  ])("answers 400 to %s in the field %s", async (query, field) => {
    const { status, text } = await send(query)

    expect(status).toBe(400)
    const error = apiErrorSchema.parse(JSON.parse(text))
    expect(error.code).toBe("validation_failed")
    expect(Object.keys(error.details?.fields ?? {})).toEqual([field])
    expect(slices).toEqual([])
  })

  it("hides itself, with any query, from who is not the superadmin", async () => {
    isSuperadmin = false

    for (const query of ["", "?page=-1"]) {
      const refused = await send(query)
      expect(refused.status).toBe(404)
      expect(refused.text).toContain('"not_found"')
    }
    expect(slices).toEqual([])
  })

  it.each(["POST", "PUT", "PATCH", "DELETE"])(
    "has no route to %s",
    async (method) => {
      expect((await send("", method)).status).toBe(404)
    }
  )
})
