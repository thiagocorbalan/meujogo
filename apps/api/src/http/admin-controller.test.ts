import {
  Controller,
  Get,
  Post,
  UseGuards,
  type INestApplication,
} from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { ADMIN_AUDIT } from "../kernel/admin-audit.js"
import type { AuthenticatedUser } from "../kernel/authenticated-user.js"
import { NotFoundError } from "../kernel/domain-error.js"
import {
  AUTHORIZE_SUPERADMIN,
  type SuperadminAccess,
} from "../kernel/superadmin-access.js"
import { TRANSACTION_RUNNER } from "../kernel/transaction-runner.js"
import { UnexpectedErrorFilter } from "../unexpected-error.filter.js"
import { AdminController } from "./admin-controller.decorator.js"
import { ADMIN_THROTTLERS } from "./admin-throttler.guard.js"
import { AuditedAction } from "./audited-action.decorator.js"
import { CurrentUser } from "./current-user.decorator.js"
import { DomainErrorFilter } from "./domain-error.filter.js"
import {
  RecentSignInGuard,
  RequireRecentSignIn,
} from "./recent-sign-in.guard.js"

@AdminController("things")
class ThingsController {
  @Get()
  read(@CurrentUser() user: AuthenticatedUser) {
    return { id: user.id }
  }

  @Post()
  @RequireRecentSignIn()
  @AuditedAction({
    action: "things.write",
    target: { type: "platform", id: "things" },
  })
  write() {
    return { ok: true }
  }
}

@AdminController("others")
class OthersController {
  @Get()
  read() {
    return { ok: true }
  }
}

@Controller("unguarded")
class UnguardedController {
  @Post()
  @UseGuards(RecentSignInGuard)
  write() {
    return "open"
  }
}

function accessOf(id: string, hasRecentSignIn = true): SuperadminAccess {
  return {
    user: {
      id,
      name: null,
      email: `${id}@example.com`,
      image: null,
      platformRole: "superadmin",
      twoFactorEnabled: true,
    },
    hasRecentSignIn,
  }
}

let access: SuperadminAccess | null
let received: Headers[]
let app: INestApplication
let url: string

beforeEach(async () => {
  access = null
  received = []
  const moduleRef = await Test.createTestingModule({
    imports: [ThrottlerModule.forRoot(ADMIN_THROTTLERS)],
    controllers: [ThingsController, OthersController, UnguardedController],
    providers: [
      {
        provide: AUTHORIZE_SUPERADMIN,
        useValue: {
          execute: async (headers: Headers) => {
            received.push(headers)
            if (!access) throw new NotFoundError()
            return access
          },
        },
      },
      { provide: ADMIN_AUDIT, useValue: { record: async () => {} } },
      {
        provide: TRANSACTION_RUNNER,
        useValue: { run: (work: () => Promise<unknown>) => work() },
      },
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

async function send(path: string, method = "GET") {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: { cookie: "session=abc" },
  })
  const headers = new Map(response.headers)
  headers.delete("date")
  return { status: response.status, headers, text: await response.text() }
}

const codeOf = ({ text }: { text: string }) =>
  (JSON.parse(text) as { code?: string }).code

describe("AdminController (RN-191)", () => {
  it("hands the account to the handler", async () => {
    access = accessOf("founder")

    const response = await send("/admin/things")

    expect(response).toMatchObject({ status: 200, text: '{"id":"founder"}' })
    expect(received[0]?.get("cookie")).toBe("session=abc")
  })

  it.each([
    ["GET", "/admin/things"],
    ["POST", "/admin/things"],
    ["HEAD", "/admin/things"],
    ["GET", "/ADMIN/things/"],
  ])("answers a refused %s %s like an unknown route", async (method, path) => {
    const unknown = await send("/admin/nothing-here", method)

    const refused = await send(path, method)

    expect(refused.status).toBe(404)
    expect(refused).toEqual(unknown)
  })

  it("never answers 429 to who is refused", async () => {
    for (let attempt = 0; attempt < 65; attempt += 1) {
      expect((await send("/admin/things")).status).toBe(404)
    }
  })

  it("limits 60 requests a minute per account, adding up the routes", async () => {
    access = accessOf("founder")
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const path = attempt % 2 ? "/admin/things" : "/admin/others"
      expect((await send(path)).status).toBe(200)
    }

    const refused = await send("/admin/things")
    expect(refused.status).toBe(429)
    expect(codeOf(refused)).toBe("rate_limited")

    access = accessOf("another")
    expect((await send("/admin/things")).status).toBe(200)
    access = null
    expect((await send("/admin/things")).status).toBe(404)
  })

  it("asks for a recent login only on the marked route", async () => {
    access = accessOf("founder", false)

    expect((await send("/admin/things")).status).toBe(200)
    const refused = await send("/admin/things", "POST")
    expect(refused.status).toBe(401)
    expect(codeOf(refused)).toBe("reauth_required")
  })

  it("lets a recent login write", async () => {
    access = accessOf("founder")

    expect((await send("/admin/things", "POST")).status).toBe(201)
  })

  it("fails closed when the recent login is asked outside the admin", async () => {
    access = accessOf("founder")

    expect((await send("/unguarded", "POST")).status).toBe(500)
  })
})
