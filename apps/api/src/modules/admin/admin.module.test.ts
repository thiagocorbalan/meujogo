import {
  Global,
  Inject,
  Injectable,
  Module,
  Param,
  Post,
  type INestApplication,
} from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import type { AddressInfo } from "node:net"
import type { Pool } from "pg"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { DATABASE, DATABASE_CASING, type Database } from "../../db/database.js"
import { DatabaseTransactions } from "../../db/database-transactions.js"
import * as schema from "../../db/schema/index.js"
import { AdminController } from "../../http/admin-controller.decorator.js"
import { ADMIN_THROTTLERS } from "../../http/admin-throttler.guard.js"
import { AuditedAction } from "../../http/audited-action.decorator.js"
import { DomainErrorFilter } from "../../http/domain-error.filter.js"
import { RequireRecentSignIn } from "../../http/recent-sign-in.guard.js"
import { NotFoundError } from "../../kernel/domain-error.js"
import { AUTHORIZE_SUPERADMIN } from "../../kernel/superadmin-access.js"
import { TRANSACTION_RUNNER } from "../../kernel/transaction-runner.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import { AdminModule } from "./admin.module.js"

type Query = string | { text: string }

/** Logs `<connection>: <first words>`, and keeps every param that arrived. */
class FakePool {
  log: string[] = []
  params: unknown[] = []
  failOn = "nothing"
  private connections = 0

  async query(input: Query, params?: unknown[]) {
    return this.run(0, input, params)
  }

  async connect() {
    const id = ++this.connections
    return {
      query: async (input: Query, params?: unknown[]) =>
        this.run(id, input, params),
      release: () => {},
    }
  }

  private async run(id: number, input: Query, params: unknown[] = []) {
    const text = typeof input === "string" ? input : input.text
    this.log.push(`${String(id)}: ${text.split(" ").slice(0, 3).join(" ")}`)
    this.params.push(...params)
    await new Promise((resolve) => setTimeout(resolve, 1))
    if (text.startsWith(this.failOn)) throw new Error("refused")
    return { rows: [] }
  }
}

@Injectable()
class Accounts {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async rename(id: string) {
    await this.db
      .update(schema.user)
      .set({ name: "x" })
      .where(eq(schema.user.id, id))
  }

  async close(id: string) {
    await this.db.transaction(async (tx) => {
      await tx.delete(schema.user).where(eq(schema.user.id, id))
    })
  }
}

@AdminController("accounts")
class AccountsController {
  constructor(@Inject(Accounts) private readonly accounts: Accounts) {}

  @Post(":id/close")
  @RequireRecentSignIn()
  @AuditedAction({
    action: "account.close",
    target: { type: "account", param: "id" },
  })
  async close(@Param("id") id: string) {
    await this.accounts.rename(id)
    await this.accounts.close(id)
    if (id === "missing") throw new NotFoundError()
    return { ok: true }
  }
}

@Module({ controllers: [AccountsController], providers: [Accounts] })
class AccountsModule {}

let pool: FakePool
let app: INestApplication
let url: string

beforeEach(async () => {
  pool = new FakePool()
  const transactions = new DatabaseTransactions(
    drizzle({
      client: pool as unknown as Pool,
      schema,
      casing: DATABASE_CASING,
    })
  )
  const shared = [
    { provide: DATABASE, useValue: transactions.database },
    { provide: TRANSACTION_RUNNER, useValue: transactions },
    { provide: ConfigService, useValue: { get: () => ["x-client-ip"] } },
    {
      provide: AUTHORIZE_SUPERADMIN,
      useValue: {
        execute: async () => ({
          user: { id: "founder", email: "founder@example.com" },
          hasRecentSignIn: true,
        }),
      },
    },
  ]

  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot(ADMIN_THROTTLERS),
      SharedModule,
      AdminModule,
      AccountsModule,
    ],
    providers: [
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

const post = (path: string) =>
  fetch(`${url}/admin/${path}`, {
    method: "POST",
    headers: { cookie: "session=s3cr3t", "content-type": "application/json" },
    body: JSON.stringify({ code: "123456" }),
  })

const ACTION = [
  `begin`,
  `update "user" set`,
  `savepoint sp1`,
  `delete from "user"`,
  `release savepoint sp1`,
]
const on = (connection: number, statements: string[]) =>
  statements.map((statement) => `${String(connection)}: ${statement}`)

describe("an audited action of another module (RN-192)", () => {
  it("shares the transaction with its repositories and the log", async () => {
    expect((await post("accounts/ana/close")).status).toBe(201)

    expect(pool.log).toEqual(
      on(1, [...ACTION, `insert into "admin_audit_log"`, "commit"])
    )
  })

  it("is undone when the log refuses the line", async () => {
    pool.failOn = `insert into "admin_audit_log"`

    expect((await post("accounts/ana/close")).status).toBe(500)

    expect(pool.log).toEqual(
      on(1, [...ACTION, `insert into "admin_audit_log"`, "rollback"])
    )
  })

  it("answers an error when the database refuses the commit", async () => {
    pool.failOn = "commit"

    expect((await post("accounts/ana/close")).status).toBe(500)
  })

  it("writes no line when it fails", async () => {
    expect((await post("accounts/missing/close")).status).toBe(404)

    expect(pool.log).toEqual(on(1, [...ACTION, "rollback"]))
  })

  it("does not mix with another one at the same time", async () => {
    await Promise.all([post("accounts/ana/close"), post("accounts/bia/close")])

    for (const connection of [1, 2]) {
      expect(
        pool.log.filter((line) => line.startsWith(`${String(connection)}: `))
      ).toEqual(
        on(connection, [...ACTION, `insert into "admin_audit_log"`, "commit"])
      )
    }
    expect(pool.log).toHaveLength(14)
  })
})

describe("POST /admin/ping", () => {
  it("writes a line without anything of the request", async () => {
    expect((await post("ping")).status).toBe(200)

    expect(pool.log).toEqual(
      on(1, ["begin", `insert into "admin_audit_log"`, "commit"])
    )
    expect(pool.params).toEqual([
      "founder",
      "admin.ping",
      "platform",
      "ping",
      "{}",
      "127.0.0.1",
    ])
  })
})
