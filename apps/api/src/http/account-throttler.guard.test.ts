import {
  Controller,
  Get,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
} from "@nestjs/common"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { AccountThrottlerGuard } from "./account-throttler.guard.js"

/** In the place of `SessionGuard`: the account goes in a header. */
class HeaderSession implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest()
    const id = request.headers["x-account"]
    if (id) request.user = { id }
    return true
  }
}

let handled: string[]

@Controller()
@UseGuards(HeaderSession, AccountThrottlerGuard)
class LimitedController {
  @Get("one")
  one() {
    handled.push("one")
  }

  @Get("other")
  other() {
    handled.push("other")
  }
}

let app: INestApplication

beforeEach(async () => {
  handled = []
  const moduleRef = await Test.createTestingModule({
    imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 2 }])],
    controllers: [LimitedController],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
})

afterEach(async () => {
  await app.close()
})

async function statusOf(path: string, account?: string): Promise<number> {
  const { port } = app.getHttpServer().address() as AddressInfo
  const { status } = await fetch(`http://127.0.0.1:${port}${path}`, {
    headers: account ? { "x-account": account } : {},
  })
  return status
}

describe("AccountThrottlerGuard", () => {
  it("adds up the routes of one account, and leaves the others alone", async () => {
    expect(await statusOf("/one", "nina")).toBe(200)
    expect(await statusOf("/other", "nina")).toBe(200)
    expect(await statusOf("/one", "nina")).toBe(429)
    expect(await statusOf("/one", "rui")).toBe(200)
  })

  it("refuses a request without an account", async () => {
    expect(await statusOf("/one")).toBe(500)
    expect(handled).toEqual([])
  })
})
