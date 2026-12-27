import { Get, Param, Post, type INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import type { AddressInfo } from "node:net"
import { of } from "rxjs"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type {
  AdminAuditAuthor,
  AdminAuditRecord,
} from "../kernel/admin-audit.js"
import { NotFoundError } from "../kernel/domain-error.js"
import {
  AUTHORIZE_SUPERADMIN,
  type SuperadminAccess,
} from "../kernel/superadmin-access.js"
import type { TransactionRunner } from "../kernel/transaction-runner.js"
import { adminProviders } from "../testing/admin-providers.js"
import { UnexpectedErrorFilter } from "../unexpected-error.filter.js"
import { AdminController } from "./admin-controller.decorator.js"
import { ADMIN_THROTTLERS } from "./admin-throttler.guard.js"
import {
  AuditNotes,
  AuditedAction,
  CurrentAuditAuthor,
  CurrentAuditNotes,
} from "./audited-action.decorator.js"
import { DomainErrorFilter } from "./domain-error.filter.js"
import { RequireRecentSignIn } from "./recent-sign-in.guard.js"

const GROUP_ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301"

/** What the actions change and the lines of the log, undone together. */
let state: { changes: string[]; lines: AdminAuditRecord[] }
let access: SuperadminAccess | null
/** What the creation answers. */
let created: unknown
let failure: { log?: Error; commit?: Error; action?: Error }

const transactions: TransactionRunner = {
  async run(work) {
    const before = structuredClone(state)
    try {
      const result = await work()
      if (failure.commit) throw failure.commit
      return result
    } catch (error) {
      state = before
      throw error
    }
  },
}

const audit = {
  async record(entry: AdminAuditRecord) {
    if (failure.log) throw failure.log
    state.lines.push(entry)
  },
}

function change(name: string) {
  state.changes.push(name)
  if (failure.action) throw failure.action
}

@AdminController("groups")
class GroupsController {
  @Get(":id")
  async open(
    @Param("id") id: string,
    @CurrentAuditAuthor() author: AdminAuditAuthor
  ) {
    const target = { type: "group", id }
    await audit.record({ author, action: "group.open", target })
    return { email: "ana@example.com" }
  }

  @Post(":id/suspend")
  @RequireRecentSignIn()
  @AuditedAction({
    action: "group.suspend",
    target: { type: "group", param: "id" },
    reason: "required",
  })
  suspend(@CurrentAuditNotes() notes: AuditNotes) {
    change("suspend")
    notes.add({ members: 12 })
    notes.add({ wasSuspended: false })
    return { ok: true }
  }

  @Post("sweep")
  @RequireRecentSignIn()
  @AuditedAction({
    action: "group.sweep",
    target: { type: "platform", id: "groups" },
  })
  sweep() {
    change("sweep")
    return of("first", "last")
  }

  @Post("create")
  @RequireRecentSignIn()
  @AuditedAction({
    action: "group.create",
    target: { type: "group", responseField: "id" },
  })
  create() {
    change("create")
    return created
  }

  @Post("forgotten")
  @RequireRecentSignIn()
  forgotten() {
    change("forgotten")
  }
}

let app: INestApplication
let url: string

beforeEach(async () => {
  state = { changes: [], lines: [] }
  failure = {}
  created = { id: GROUP_ID.toUpperCase(), name: "Racha" }
  access = {
    user: {
      id: "founder",
      name: "Fundador",
      email: "founder@example.com",
      image: null,
      platformRole: "superadmin",
      twoFactorEnabled: true,
    },
    hasRecentSignIn: true,
  }
  const moduleRef = await Test.createTestingModule({
    imports: [ThrottlerModule.forRoot(ADMIN_THROTTLERS)],
    controllers: [GroupsController],
    providers: [
      {
        provide: AUTHORIZE_SUPERADMIN,
        useValue: {
          execute: async () => {
            if (!access) throw new NotFoundError()
            return access
          },
        },
      },
      ...adminProviders({ audit, transactions, ipHeaders: ["x-client-ip"] }),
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

async function send(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = { "x-client-ip": "203.0.113.7" }
) {
  const response = await fetch(`${url}/admin/groups/${path}`, {
    method,
    headers: { ...headers, "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  const text = await response.text()
  return { status: response.status, text }
}

const suspend = (body: unknown = { reason: "Ofensas" }, id = GROUP_ID) =>
  send("POST", `${id}/suspend`, body)

const codeOf = ({ text }: { text: string }) =>
  (JSON.parse(text) as { code?: string }).code

describe("AdminAuditInterceptor (RN-192)", () => {
  it("writes who, what, the target, the reason, the address and the notes", async () => {
    const response = await suspend({
      reason: " Ofensas ",
      token: "s3cr3t",
      email: "ana@example.com",
    })

    expect(response).toEqual({ status: 201, text: '{"ok":true}' })
    expect(state).toEqual({
      changes: ["suspend"],
      lines: [
        {
          author: { userId: "founder", ip: "203.0.113.7" },
          action: "group.suspend",
          target: { type: "group", id: GROUP_ID },
          reason: "Ofensas",
          data: { members: 12, wasSuspended: false },
        },
      ],
    })
  })

  it("writes a fixed target, no reason and no notes", async () => {
    const response = await send("POST", "sweep", { reason: "não pedido" })

    expect(response).toEqual({ status: 201, text: "last" })
    expect(state.lines).toEqual([
      {
        author: { userId: "founder", ip: "203.0.113.7" },
        action: "group.sweep",
        target: { type: "platform", id: "groups" },
        data: {},
      },
    ])
  })

  it("writes one spelling of the target", async () => {
    await suspend(undefined, GROUP_ID.toUpperCase())

    expect(state.lines[0]?.target.id).toBe(GROUP_ID)
  })

  it("writes the target that only the response tells", async () => {
    const response = await send("POST", "create", { id: "from the body" })

    expect(response).toEqual({ status: 201, text: JSON.stringify(created) })
    expect(state).toEqual({
      changes: ["create"],
      lines: [
        {
          author: { userId: "founder", ip: "203.0.113.7" },
          action: "group.create",
          target: { type: "group", id: GROUP_ID },
          data: {},
        },
      ],
    })
  })

  it.each([undefined, null, "id", {}, { id: 1 }, { id: "" }, { id: "a\nb" }])(
    "undoes the action whose response has no target: %j",
    async (response) => {
      created = response

      expect((await send("POST", "create", { id: GROUP_ID })).status).toBe(500)
      expect(state).toEqual({ changes: [], lines: [] })
    }
  )

  it("takes the address of the connection when the header is not one", async () => {
    await send("POST", "sweep", {}, { "x-client-ip": "'; drop table" })

    expect(state.lines[0]?.author.ip).toBe("127.0.0.1")
  })

  it.each(["log", "commit"] as const)(
    "undoes the action when the %s fails",
    async (step) => {
      failure[step] = new Error("refused")

      const response = await suspend()

      expect(response.status).toBe(500)
      expect(codeOf(response)).toBe("internal_error")
      expect(state).toEqual({ changes: [], lines: [] })
    }
  )

  it("leaves no line, and the error as it was, when the action fails", async () => {
    failure.action = new NotFoundError()

    const response = await suspend()

    expect(response.status).toBe(404)
    expect(state).toEqual({ changes: [], lines: [] })
  })

  it.each([undefined, [], {}, { reason: "" }, { reason: " \u200b" }])(
    "refuses to act without a visible reason: %j",
    async (body) => {
      const response = await send("POST", `${GROUP_ID}/suspend`, body)

      expect(response.status).toBe(400)
      expect(JSON.parse(response.text)).toMatchObject({
        code: "validation_failed",
        details: { fields: { reason: ["Escreva o motivo."] } },
      })
      expect(state).toEqual({ changes: [], lines: [] })
    }
  )

  it.each(["%00", "a%0Ab", "a".repeat(201)])(
    "does not find the target %s",
    async (id) => {
      expect((await suspend(undefined, id)).status).toBe(404)
      expect(state).toEqual({ changes: [], lines: [] })
    }
  )

  it("does not run a write that forgot the declaration", async () => {
    expect((await send("POST", "forgotten")).status).toBe(500)
    expect(state).toEqual({ changes: [], lines: [] })
  })

  it("keeps the refusals as they were, without a line", async () => {
    if (access) access = { ...access, hasRecentSignIn: false }
    const stale = await suspend({})
    expect([stale.status, codeOf(stale)]).toEqual([401, "reauth_required"])

    access = null
    for (const path of [`${GROUP_ID}/suspend`, "sweep", "forgotten"]) {
      const refused = await send("POST", path, {})
      expect([refused.status, codeOf(refused)]).toEqual([404, "not_found"])
    }
    expect(state).toEqual({ changes: [], lines: [] })
  })

  it("does not write a line for who passed the limit", async () => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await send("POST", "sweep", {})
    }

    expect((await send("POST", "sweep", {})).status).toBe(429)
    expect(state.lines).toHaveLength(60)
  })
})

describe("a read of personal data (RN-192)", () => {
  it("writes its line with the author of the request", async () => {
    const response = await send("GET", GROUP_ID)

    expect(response.status).toBe(200)
    expect(state.lines).toEqual([
      {
        author: { userId: "founder", ip: "203.0.113.7" },
        action: "group.open",
        target: { type: "group", id: GROUP_ID },
      },
    ])
  })

  it("keeps the data inside when the log fails", async () => {
    failure.log = new Error("refused")

    const response = await send("GET", GROUP_ID)

    expect(response.status).toBe(500)
    expect(response.text).not.toContain("ana@example.com")
  })
})
