import type { INestApplication } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import { adminPingSchema } from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { ADMIN_THROTTLERS } from "../../../http/admin-throttler.guard.js"
import { ADMIN_AUDIT } from "../../../kernel/admin-audit.js"
import {
  AUTHORIZE_SUPERADMIN,
  type SuperadminAccess,
} from "../../../kernel/superadmin-access.js"
import { TRANSACTION_RUNNER } from "../../../kernel/transaction-runner.js"
import { PingController } from "./ping.controller.js"

const access: SuperadminAccess = {
  user: {
    id: "founder",
    name: null,
    email: "founder@example.com",
    image: null,
    platformRole: "superadmin",
    twoFactorEnabled: true,
  },
  hasRecentSignIn: true,
}

let app: INestApplication

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [ThrottlerModule.forRoot(ADMIN_THROTTLERS)],
    controllers: [PingController],
    providers: [
      {
        provide: AUTHORIZE_SUPERADMIN,
        useValue: { execute: async () => access },
      },
      { provide: ADMIN_AUDIT, useValue: { record: async () => {} } },
      {
        provide: TRANSACTION_RUNNER,
        useValue: { run: (work: () => Promise<unknown>) => work() },
      },
      { provide: ConfigService, useValue: { get: () => [] } },
    ],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
})

afterAll(async () => {
  await app?.close()
})

describe("/admin/ping", () => {
  it.each(["GET", "POST"])("answers %s with the contract", async (method) => {
    const { port } = app.getHttpServer().address() as AddressInfo

    const response = await fetch(`http://127.0.0.1:${port}/admin/ping`, {
      method,
    })

    expect(response.status).toBe(200)
    const body: unknown = await response.json()
    expect(adminPingSchema.parse(body)).toEqual(body)
  })
})
