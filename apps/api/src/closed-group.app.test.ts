import type { INestApplication } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import type { AddressInfo } from "node:net"
import { afterEach, expect, it, vi } from "vitest"
import { AppModule } from "./app.module.js"
import { DatabaseTransactions } from "./db/database-transactions.js"
import { DATABASE } from "./db/database.js"
import { AUTHENTICATE_REQUEST } from "./kernel/authenticate-request.js"
import type { GroupRole } from "./kernel/group-role.js"
import { PRIVATE_IMAGE_STORE } from "./kernel/private-image-store.js"
import { READ_SNAPSHOT } from "./kernel/read-snapshot.js"
import {
  AFTER_COMMIT,
  TRANSACTION_RUNNER,
} from "./kernel/transaction-runner.js"
import { databaseAnswering } from "./testing/fake-database.js"

// The module validates the environment while it is being imported.
vi.hoisted(() => {
  const env = {
    NODE_ENV: "development",
    DATABASE_URL: "postgres://test:test@127.0.0.1:1/test",
    BETTER_AUTH_SECRET: "test-only-secret-0123456789-abcdefghij",
    BETTER_AUTH_URL: "http://localhost:5000",
    WEB_ORIGIN: "http://localhost:8080",
  }
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
})

const PHOTO =
  "/groups/racha/sessions/0199a0a0-0000-7000-8000-000000000001/champion-photo"

let app: INestApplication

afterEach(async () => {
  await app.close()
})

/** The real guards and repositories. The account has the role in the group, closed or not. */
async function start(role: GroupRole, isClosed: boolean) {
  const { db, queries } = databaseAnswering((text) => {
    const isMembership = text.includes(`"group_member"."user_id" = `)
    const asksForOpen = text.includes(`"group"."closed_at" is null`)
    if (!isMembership || (isClosed && asksForOpen)) return []
    return [["group_1", "racha", "member_1", role]]
  })
  const transactions = new DatabaseTransactions(db)
  const touched: string[] = []
  const touch = (name: string) => async () => void touched.push(name)
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AUTHENTICATE_REQUEST)
    .useValue({ execute: async () => ({ id: "ana" }) })
    .overrideProvider(DATABASE)
    .useValue(transactions.database)
    .overrideProvider(PRIVATE_IMAGE_STORE)
    .useValue({
      ...{ save: touch("save"), read: touch("read"), delete: touch("delete") },
      listSavedBefore: async () => [],
    })
  for (const port of [TRANSACTION_RUNNER, READ_SNAPSHOT, AFTER_COMMIT]) {
    builder.overrideProvider(port).useValue(transactions)
  }
  app = (await builder.compile()).createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  const { port } = app.getHttpServer().address() as AddressInfo
  const send = async (method: string, path: string) => {
    const body = method === "PUT" ? photoForm() : null
    queries.length = 0
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      ...{ method, body },
    })
    return {
      answer: [response.status, await response.text()],
      hasPassedTheGuard: queries.length > 1,
    }
  }
  return { send, touched }
}

function photoForm(): FormData {
  const form = new FormData()
  form.set("file", new File([new Uint8Array([1])], "photo.jpg"))
  return form
}

const ROUTES = [
  ["GET", PHOTO],
  ["PUT", PHOTO],
  ["DELETE", PHOTO],
  ["GET", "/groups/racha/hall-of-fame"],
] as const

it.each(["owner", "admin", "player"] as const)(
  "refuses the photo and the hall of a closed group to its %s, like its other routes (RN-238)",
  async (role) => {
    const { send, touched } = await start(role, true)
    const { answer: refusal } = await send("GET", "/groups/racha")
    expect(refusal[0]).toBe(404)

    for (const [method, path] of ROUTES) {
      expect(await send(method, path)).toEqual({
        answer: refusal,
        hasPassedTheGuard: false,
      })
    }
    expect(touched).toEqual([])
  }
)

it("lets the same owner through while the group is open", async () => {
  const { send } = await start("owner", false)

  for (const [method, path] of ROUTES) {
    expect(await send(method, path)).toMatchObject({ hasPassedTheGuard: true })
  }
})
