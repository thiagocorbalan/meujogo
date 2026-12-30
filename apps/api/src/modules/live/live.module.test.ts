import { Global, Logger, Module, type INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import { liveUpdateSchema } from "@meujogo/shared"
import { connect, type AddressInfo, type Socket } from "node:net"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DATABASE } from "../../db/database.js"
import { ADMIN_THROTTLERS } from "../../http/admin-throttler.guard.js"
import { DomainErrorFilter } from "../../http/domain-error.filter.js"
import {
  AUTHENTICATE_REQUEST,
  CONFIRM_AUTHENTICATION,
} from "../../kernel/authenticate-request.js"
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from "../../kernel/domain-error.js"
import { AUTHORIZE_GROUP_MEMBER } from "../../kernel/group-access.js"
import {
  LIVE_UPDATES,
  type LiveUpdates,
  type SessionChange,
} from "../../kernel/live-updates.js"
import { AFTER_COMMIT } from "../../kernel/transaction-runner.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import { LiveHub } from "./application/live-hub.js"
import { SESSION_DIRECTORY } from "./application/ports/session-directory.js"
import { LiveModule } from "./live.module.js"
import { LIVE_ERROR_RESPONSES } from "./presentation/live-error-responses.js"

const TONIGHT = "3f0c2b1e-8a4d-4c6f-9b7e-000000000001"
const ANOTHER = "3f0c2b1e-8a4d-4c6f-9b7e-000000000002"
const OF_OTHERS = "3f0c2b1e-8a4d-4c6f-9b7e-000000000003"
/** The one that sweeps the counts of the limit per minute. */
const TIMERS_OF_THROTTLER = 1
const MATCH = "3f0c2b1e-8a4d-4c6f-9b7e-000000000004"
const WEB_ORIGIN = "http://web.test"

/** The slug of each group is its id, and the cookie is the id of the account. */
const world = {
  members: new Set<string>(),
  signedOut: new Set<string>(),
  sessions: new Map<string, string>(),
  confirmationFailure: null as Error | null,
  lookUpSession: async () => {},
}

let app: INestApplication
let port: number
let hub: LiveHub
let clients: AbortController[]

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
  clients = []
  world.members = new Set(["racha ana", "racha rui", "pelada ana"])
  world.signedOut = new Set()
  world.sessions = new Map([
    [TONIGHT, "racha"],
    [ANOTHER, "racha"],
    [OF_OTHERS, "pelada"],
  ])
  world.confirmationFailure = null
  world.lookUpSession = async () => {}

  const authenticate = async (headers: Headers) => {
    const id = headers.get("cookie")
    if (!id || world.signedOut.has(id)) throw new UnauthenticatedError()
    return { id }
  }
  const shared = [
    { provide: DATABASE, useValue: null },
    {
      provide: AFTER_COMMIT,
      useValue: { afterCommit: (effect: () => void) => effect() },
    },
    { provide: AUTHENTICATE_REQUEST, useValue: { execute: authenticate } },
    {
      provide: CONFIRM_AUTHENTICATION,
      useValue: {
        execute: async (headers: Headers) => {
          if (world.confirmationFailure) throw world.confirmationFailure
          return authenticate(headers)
        },
      },
    },
    {
      provide: AUTHORIZE_GROUP_MEMBER,
      useValue: {
        execute: async ({ slug, userId }: Record<string, string>) => {
          if (userId === "guest") throw new ForbiddenError()
          if (!world.members.has(`${slug} ${userId}`)) throw new NotFoundError()
          return { groupId: slug, slug, memberId: "m", role: "player" }
        },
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
      LiveModule,
    ],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(LIVE_ERROR_RESPONSES),
      },
    ],
  })
    .overrideProvider(SESSION_DIRECTORY)
    .useValue({
      has: async ({ groupId, sessionId }: Record<string, string>) => {
        await world.lookUpSession()
        return world.sessions.get(sessionId ?? "") === groupId
      },
    })
    .compile()
  app = moduleRef.createNestApplication({ logger: false })
  app.enableCors({ origin: [WEB_ORIGIN], credentials: true })
  await app.listen(0, "127.0.0.1")
  port = (app.getHttpServer().address() as AddressInfo).port
  hub = app.get(LiveHub, { strict: false })
})

afterEach(async () => {
  for (const client of clients) client.abort()
  await app.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const pathOf = (sessionId = TONIGHT, slug = "racha") =>
  `/groups/${slug}/sessions/${sessionId}/events`

async function open(
  account: string | null,
  { sessionId = TONIGHT, slug = "racha" } = {}
) {
  const client = new AbortController()
  clients.push(client)
  const response = await fetch(
    `http://127.0.0.1:${String(port)}${pathOf(sessionId, slug)}`,
    {
      signal: client.signal,
      headers: { Origin: WEB_ORIGIN, ...(account && { cookie: account }) },
    }
  )
  const decoder = new TextDecoder()
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let text = ""
  const readMore = async (): Promise<boolean> => {
    reader ??= response.body?.getReader()
    const chunk = await reader?.read()
    if (!chunk || chunk.done) return false
    text += decoder.decode(chunk.value, { stream: true })
    return true
  }
  return {
    response,
    leave: () => client.abort(),
    /** What came until the text shows up. */
    async until(expected: string): Promise<string> {
      while (!text.includes(expected)) {
        if (!(await readMore())) throw new Error(`Ended with: ${text}`)
      }
      return text
    },
    /** Everything, once the server ends it. */
    async rest(): Promise<string> {
      while (await readMore());
      return text
    },
  }
}

const publish = (change: Partial<SessionChange> = {}) =>
  app.get<LiveUpdates>(LIVE_UPDATES, { strict: false }).publish({
    groupId: "racha",
    sessionId: TONIGHT,
    changes: ["match"],
    ...change,
  })

const codeOf = async (response: Response) =>
  ((await response.json()) as { code: string }).code

const nobodyIsLeft = () =>
  vi.waitFor(() => {
    expect(hub.connectionCount).toBe(0)
    expect(vi.getTimerCount()).toBe(TIMERS_OF_THROTTLER)
  })

describe("GET S/events: who may listen", () => {
  it.each([
    ["without a login", null, {}, 401, "unauthenticated"],
    ["to a stranger", "zeca", {}, 404, "not_found"],
    ["to a role that is not enough", "guest", {}, 403, "forbidden"],
    [
      "for the session of another group",
      "ana",
      { sessionId: OF_OTHERS },
      404,
      "not_found",
    ],
    ["for a malformed id", "ana", { sessionId: "1" }, 404, "not_found"],
  ])("refuses it %s", async (_who, account, where, status, code) => {
    const { response } = await open(account, where)

    expect(response.status).toBe(status)
    expect(await codeOf(response)).toBe(code)
    expect(hub.connectionCount).toBe(0)
  })

  it("opens a stream that no proxy holds nor keeps, for the web only", async () => {
    const { response, until } = await open("rui")

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/event-stream")
    expect(response.headers.get("cache-control")).toContain("no-store")
    expect(response.headers.get("x-accel-buffering")).toBe("no")
    expect(response.headers.get("access-control-allow-origin")).toBe(WEB_ORIGIN)
    expect(response.headers.get("access-control-allow-credentials")).toBe(
      "true"
    )
    expect(await until("{}\n\n")).toContain("event: ready\nid: 1\ndata: {}\n\n")
  })
})

describe("what arrives", () => {
  it("is what to read again, and nothing else (RN-216)", async () => {
    const { until } = await open("rui")
    await until("ready")

    publish({
      changes: ["session", "match"],
      matchId: MATCH,
      ...{ skill: "high", playerName: "Pedro" },
    })

    const text = await until('update\nid: 2\ndata: {"changes"')
    const data = JSON.parse(text.trim().split("data: ").at(-1) ?? "")
    expect(data).toEqual({ changes: ["session", "match"], matchId: MATCH })
    expect(Object.keys(data)).toEqual(["changes", "matchId"])
    expect(liveUpdateSchema.safeParse(data).success).toBe(true)
  })

  it("is only of that session of that group", async () => {
    const { until } = await open("ana")
    await until("ready")

    publish({ sessionId: ANOTHER, matchId: ANOTHER })
    publish({ groupId: "pelada", matchId: OF_OTHERS })
    publish({ matchId: MATCH })

    const text = await until(MATCH)
    expect(text).not.toContain(ANOTHER)
    expect(text).not.toContain(OF_OTHERS)
  })

  it("includes a sign of life every 30 seconds", async () => {
    const { until } = await open("ana")
    await until("ready")

    await vi.advanceTimersByTimeAsync(30_000)

    expect(await until("ping")).toContain("event: ping\nid: 2\ndata: {}")
  })
})

describe("who loses the access is cut in up to 30 seconds", () => {
  it.each<[string, () => void]>([
    ["left or was removed", () => world.members.delete("racha rui")],
    ["signed out", () => world.signedOut.add("rui")],
    [
      "cannot be confirmed",
      () => (world.confirmationFailure = new Error("refused")),
    ],
  ])("when the account %s", async (_why, lose) => {
    const { until, rest } = await open("rui")
    await until("ready")
    lose()

    await vi.advanceTimersByTimeAsync(30_000)

    expect(await rest()).not.toContain("ping")
    await nobodyIsLeft()
  })

  it("logs neither the cookie nor what the failure says", async () => {
    const warn = vi.spyOn(Logger.prototype, "warn")
    const { until, rest } = await open("rui")
    await until("ready")
    world.confirmationFailure = new Error("params: rui@example.com, cookie")

    await vi.advanceTimersByTimeAsync(30_000)
    await rest()

    expect(warn.mock.calls).toEqual([["Live updates failed (Error)"]])
  })
})

describe("the place of who listens", () => {
  it("is given back when the page closes", async () => {
    const { until, leave } = await open("ana")
    await until("ready")
    expect(hub.connectionCount).toBe(1)

    leave()

    await nobodyIsLeft()
  })

  it("is never taken by who leaves before it opens", async () => {
    let answer = () => {}
    const asked = new Promise<void>((resolve) => {
      world.lookUpSession = () => {
        resolve()
        return new Promise((found) => (answer = found))
      }
    })
    const opening = open("ana").catch(() => {})
    await asked

    clients[0]?.abort()
    await opening
    await new Promise((resolve) => setTimeout(resolve, 20))
    answer()
    await new Promise((resolve) => setTimeout(resolve, 20))

    await nobodyIsLeft()
  })

  it("is not taken when the opening fails", async () => {
    world.lookUpSession = () => Promise.reject(new Error("refused"))

    const { response } = await open("ana")

    expect(response.status).toBe(500)
    expect(await codeOf(response)).toBe("internal_error")
    await nobodyIsLeft()
  })

  it("is one of 10, even when they are asked for at once", async () => {
    const oldest = await open("ana")
    await oldest.until("ready")
    const opened = await Promise.all(
      Array.from({ length: 15 }, (_, index) =>
        open(
          "ana",
          index % 2 === 0 ? {} : { slug: "pelada", sessionId: OF_OTHERS }
        )
      )
    )

    for (const { response } of opened) expect(response.status).toBe(200)
    expect(hub.connectionCount).toBe(10)
    expect(await oldest.rest()).toContain("ready")
    expect((await open("rui")).response.status).toBe(200)
    expect(hub.connectionCount).toBe(11)
  })
})

it("limits the openings of an account to 60 a minute, the refused ones too", async () => {
  for (let count = 0; count < 60; count++) {
    const { response } = await open("ana", { sessionId: OF_OTHERS })
    expect(await codeOf(response)).toBe("not_found")
  }

  const { response } = await open("ana")

  expect(response.status).toBe(429)
  expect(await codeOf(response)).toBe("rate_limited")
  expect((await open("rui")).response.status).toBe(200)
})

it("refuses with 503 when the server is full, and logs only how many there are", async () => {
  const warn = vi.spyOn(Logger.prototype, "warn")
  for (let index = 0; index < 1000; index++) {
    hub.open(
      { groupId: "racha", sessionId: TONIGHT, userId: String(index) },
      { receive: () => {}, end: () => {} },
      async () => {}
    )
  }

  for (const account of ["ana", "rui"]) {
    const { response } = await open(account)
    expect(response.status).toBe(503)
    expect(await codeOf(response)).toBe("live_updates_unavailable")
  }

  expect(warn.mock.calls).toEqual([
    ["Live updates are full (1000 connections)"],
  ])
})

it("ends every channel when the server stops, and does not hold it", async () => {
  const listeners = [await open("ana"), await open("rui")]
  await Promise.all(listeners.map(({ until }) => until("ready")))
  // The connections stay open for this long after their last answer.
  app.getHttpServer().keepAliveTimeout = 1

  await app.close()

  for (const { rest } of listeners) expect(await rest()).toContain("ready")
  expect(hub.connectionCount).toBe(0)
})

it("drops who does not read instead of keeping its messages", async () => {
  const socket = await new Promise<Socket>((resolve) => {
    const opened = connect({ port, host: "127.0.0.1" }, () => resolve(opened))
  })
  socket.pause()
  socket.on("error", () => {})
  socket.write(
    `GET ${pathOf()} HTTP/1.1\r\nHost: api.test\r\nCookie: ana\r\n\r\n`
  )
  await vi.waitFor(() => expect(hub.connectionCount).toBe(1))
  const reading = await open("rui")

  let published = 0
  while (hub.connectionCount === 2 && published < 500_000) {
    publish({ matchId: MATCH })
    published++
    if (published % 50 === 0)
      await new Promise((resolve) => setImmediate(resolve))
    if (published % 5000 === 0)
      await reading.until(`id: ${String(published)}\n`)
  }

  expect(hub.connectionCount).toBe(1)
  expect(reading.response.status).toBe(200)
  socket.destroy()
}, 20_000)
