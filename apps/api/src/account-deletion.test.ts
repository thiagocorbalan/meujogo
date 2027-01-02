import { Global, Module, type INestApplication } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import type { AddressInfo } from "node:net"
import { afterEach, describe, expect, it } from "vitest"
import { DATABASE } from "./db/database.js"
import { DatabaseTransactions } from "./db/database-transactions.js"
import { ADMIN_THROTTLERS } from "./http/admin-throttler.guard.js"
import { DomainErrorFilter } from "./http/domain-error.filter.js"
import { AUTHENTICATE_REQUEST } from "./kernel/authenticate-request.js"
import { FORGET_SESSION } from "./kernel/forget-session.js"
import { AUTHORIZE_GROUP_MEMBER } from "./kernel/group-access.js"
import { IMAGE_STORE } from "./kernel/image-store.js"
import { LIVE_UPDATES } from "./kernel/live-updates.js"
import { PRIVATE_IMAGE_STORE } from "./kernel/private-image-store.js"
import { READ_SNAPSHOT } from "./kernel/read-snapshot.js"
import {
  AFTER_COMMIT,
  TRANSACTION_RUNNER,
} from "./kernel/transaction-runner.js"
import { VENUE_VESTS } from "./kernel/venue-vests.js"
import { AccountModule } from "./modules/account/account.module.js"
import { AfterCommitLiveUpdates } from "./modules/live/infrastructure/after-commit-live-updates.js"
import { SESSION_ERROR_RESPONSES } from "./modules/sessions/presentation/session-error-responses.js"
import { SessionsModule } from "./modules/sessions/sessions.module.js"
import { databaseAnswering } from "./testing/fake-database.js"
import { UnexpectedErrorFilter } from "./unexpected-error.filter.js"

let app: INestApplication

afterEach(() => app.close())

/** The real modules and repositories, over a database that only answers. */
async function start(answer: (text: string) => unknown[][]) {
  const { db, queries } = databaseAnswering(answer)
  const transactions = new DatabaseTransactions(db)
  /** Each change, after the statement that came right before it. */
  const published: unknown[] = []
  const deletedPhotos: string[] = []
  const updates = new AfterCommitLiveUpdates(
    transactions,
    {
      publish: (change) => published.push([queries.at(-1)?.text, change]),
    },
    (error) => {
      throw error
    }
  )
  const shared = [
    { provide: LIVE_UPDATES, useValue: updates },
    { provide: DATABASE, useValue: transactions.database },
    { provide: TRANSACTION_RUNNER, useValue: transactions },
    { provide: READ_SNAPSHOT, useValue: transactions },
    { provide: AFTER_COMMIT, useValue: transactions },
    { provide: IMAGE_STORE, useValue: {} },
    {
      provide: PRIVATE_IMAGE_STORE,
      useValue: {
        listSavedBefore: async () => [],
        delete: async (key: string) => deletedPhotos.push(key),
      },
    },
    {
      provide: ConfigService,
      useValue: new ConfigService({ BETTER_AUTH_URL: "https://api.test" }),
    },
    { provide: VENUE_VESTS, useValue: {} },
    { provide: AUTHORIZE_GROUP_MEMBER, useValue: {} },
    { provide: FORGET_SESSION, useValue: { execute: async () => [] } },
    {
      provide: AUTHENTICATE_REQUEST,
      useValue: { execute: async () => ({ id: "ana" }) },
    },
  ]

  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot(ADMIN_THROTTLERS),
      SharedModule,
      AccountModule,
      SessionsModule,
    ],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(SESSION_ERROR_RESPONSES),
      },
    ],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  const { port } = app.getHttpServer().address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}/me`,
    queries,
    published,
    deletedPhotos,
  }
}

const isSessionLock = (text: string) =>
  text.includes(`from "game_session"`) && text.endsWith("for no key update")

function accountOfAna(text: string): unknown[][] {
  return text.includes(`from "user"`)
    ? [["ana", "ana@example.com", "user"]]
    : []
}

describe("DELETE /me with the sessions of the account", () => {
  it.each([
    ["is held for too long", "55P03"],
    ["ends in a deadlock", "40P01"],
  ])(
    "answers account_busy and keeps the account when a session %s",
    async (_why, code) => {
      const { url, queries } = await start((text) => {
        if (!isSessionLock(text)) return accountOfAna(text)
        throw Object.assign(new Error("refused"), { code })
      })

      const response = await fetch(url, { method: "DELETE" })

      expect(response.status).toBe(503)
      expect(await response.json()).toMatchObject({ code: "account_busy" })
      const texts = queries.map(({ text }) => text)
      expect(texts.some((text) => text.startsWith("delete"))).toBe(false)
      expect(texts.at(-1)).toBe("rollback")
    }
  )

  it("keeps the account of who is in a game in progress", async () => {
    const { url, queries } = await start((text) => {
      if (isSessionLock(text)) return [["session_1", "group_1", "in_progress"]]
      if (text.includes(`from "attendance"`)) return [["attendance_1"]]
      return accountOfAna(text)
    })

    const response = await fetch(url, { method: "DELETE" })

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({
      code: "session_in_progress",
      message:
        "Você está num jogo em andamento. Dá para excluir a conta quando ele acabar.",
    })
    const texts = queries.map(({ text }) => text)
    expect(texts.some((text) => /^(delete|update)/.test(text))).toBe(false)
    expect(texts.at(-1)).toBe("rollback")
  })

  it("closes the group of who is alone in it, and keeps the photos of its champions (RN-238)", async () => {
    const { url, queries, deletedPhotos } = await start((text) =>
      text.includes(`count("other"."id")`)
        ? [["group_1", "racha", "Racha", false, 0]]
        : accountOfAna(text)
    )

    expect((await fetch(url, { method: "DELETE" })).status).toBe(204)

    const texts = queries.map(({ text }) => text)
    expect(texts).toContainEqual(
      expect.stringMatching(/^update "group" set "closed_at"/)
    )
    expect(texts.filter((text) => text.includes("champion_photo_key"))).toEqual(
      []
    )
    expect(deletedPhotos).toEqual([])
  })

  it("waits for the sessions with a limit, in the transaction of the deletion", async () => {
    const { url, queries, published } = await start((text) =>
      isSessionLock(text)
        ? [["session_1", "group_1", "drawn"]]
        : accountOfAna(text)
    )

    expect((await fetch(url, { method: "DELETE" })).status).toBe(204)

    const texts = queries.map(({ text }) => text)
    const positionOf = (start: string) =>
      texts.findIndex((text) => text.startsWith(start))
    const order = [
      positionOf("begin"),
      positionOf("set local lock_timeout"),
      texts.findIndex(isSessionLock),
      positionOf(`delete from "attendance"`),
      positionOf(`update "player"`),
      positionOf(`delete from "user"`),
      positionOf("commit"),
    ]
    expect(order).not.toContain(-1)
    expect(order).toEqual(order.toSorted((a, b) => a - b))
    expect(published).toEqual([
      [
        "commit",
        {
          groupId: "group_1",
          sessionId: "session_1",
          changes: ["attendance", "teams"],
        },
      ],
    ])
  })

  it("tells nobody when the deletion is undone at the end", async () => {
    const { url, published } = await start((text) => {
      if (text === "commit") throw new Error("refused")
      return isSessionLock(text)
        ? [["session_1", "group_1", "drawn"]]
        : accountOfAna(text)
    })

    expect((await fetch(url, { method: "DELETE" })).status).toBe(500)

    expect(published).toEqual([])
  })
})
