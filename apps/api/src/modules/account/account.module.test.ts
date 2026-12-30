import { Global, Module, type INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import {
  accountSchema,
  ownerMustTransferGroupErrorSchema,
} from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { DATABASE } from "../../db/database.js"
import { DomainErrorFilter } from "../../http/domain-error.filter.js"
import { ACCOUNT_GAMES } from "../../kernel/account-games.js"
import { AUTHENTICATE_REQUEST } from "../../kernel/authenticate-request.js"
import { UnauthenticatedError } from "../../kernel/domain-error.js"
import { FORGET_SESSION } from "../../kernel/forget-session.js"
import { IMAGE_STORE } from "../../kernel/image-store.js"
import { TRANSACTION_RUNNER } from "../../kernel/transaction-runner.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import { AccountModule } from "./account.module.js"
import {
  ACCOUNT_REPOSITORY,
  type AccountInDeletion,
  type AccountRecord,
  type AccountRepository,
} from "./application/ports/account-repository.js"
import type { OwnedGroup } from "./domain/account-deletion.js"
import { AccountBusyError } from "./domain/account-errors.js"
import { ACCOUNT_ERROR_RESPONSES } from "./presentation/account-error-responses.js"

const FORGOTTEN = [
  "session=; Max-Age=0; Path=/; HttpOnly",
  "session_data=; Max-Age=0; Path=/",
]

const RACHA: OwnedGroup = {
  id: "3f0c2b1e-8a4d-4c6f-9b7e-1d2a3c4b5e6f",
  slug: "racha-do-bolinha",
  name: "Racha do Bolinha",
  isSuspended: false,
  otherActiveMembers: 0,
}
const PELADA: OwnedGroup = {
  ...RACHA,
  id: "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e",
  slug: "pelada",
  name: "Pelada",
}

const refOf = ({ id, slug, name }: OwnedGroup) => ({ id, slug, name })

const PLAYER = {
  group: refOf(RACHA),
  player: {
    id: "0b8f6d2a-5c1e-4f7a-8d3b-9e2c1a4f6b7d",
    name: "Ana",
    nickname: null,
    avatarKey: "ana.webp",
  },
}

class InMemoryAccounts implements AccountRepository {
  rows = new Map<string, AccountRecord>()
  closed: string[] = []
  removed: string[] = []
  /** The step of the deletion that the database refuses. */
  failOn: keyof AccountInDeletion | null = null
  isBusy = false
  /** What another request does before the locks are taken. */
  beforeLock: () => void = () => undefined

  add(id: string, extra: Partial<AccountRecord> = {}): void {
    this.rows.set(id, {
      id,
      email: `${id}@example.com`,
      signInMethod: "email_code",
      players: [],
      isProtected: false,
      ownedGroups: [],
      ...extra,
    })
  }

  async find(userId: string): Promise<AccountRecord | null> {
    return this.rows.get(userId) ?? null
  }

  async delete<Result>(
    userId: string,
    work: (account: AccountInDeletion) => Promise<Result>
  ): Promise<Result> {
    if (this.isBusy) throw new AccountBusyError()
    this.beforeLock()
    const { rows, closed, removed } = this
    this.rows = new Map(rows)
    this.closed = [...closed]
    this.removed = [...removed]
    const step = (name: keyof AccountInDeletion) => {
      if (this.failOn === name) throw new Error("refused")
    }
    try {
      const account = this.rows.get(userId)
      if (!account) throw new UnauthenticatedError()
      return await work({
        ...account,
        closeGroups: async (groupIds) => {
          this.closed.push(...groupIds)
          step("closeGroups")
        },
        removePlayers: async () => {
          this.removed.push(...account.players.map(({ player }) => player.id))
          step("removePlayers")
          return account.players.flatMap(({ player }) => player.avatarKey ?? [])
        },
        erase: async () => {
          this.rows.delete(userId)
          step("erase")
        },
      })
    } catch (error) {
      Object.assign(this, { rows, closed, removed })
      throw error
    }
  }
}

const inTransaction = <Result>(work: () => Promise<Result>) => work()

let accounts: InMemoryAccounts
let canceled: string[]
let gamesFailure: Error | null
let images: Set<string>
let app: INestApplication
let url: string

beforeEach(async () => {
  accounts = new InMemoryAccounts()
  canceled = []
  gamesFailure = null
  images = new Set(["ana.webp", "bia.webp"])
  const shared = [
    { provide: DATABASE, useValue: null },
    {
      provide: IMAGE_STORE,
      useValue: {
        delete: async (key: string) => void images.delete(key),
        urlOf: (key: string) => `https://api.test/uploads/${key}`,
      },
    },
    { provide: TRANSACTION_RUNNER, useValue: { run: inTransaction } },
    {
      provide: ACCOUNT_GAMES,
      useValue: {
        cancelAttendance: async (userId: string) => {
          if (gamesFailure) throw gamesFailure
          canceled.push(userId)
        },
      },
    },
    { provide: FORGET_SESSION, useValue: { execute: async () => FORGOTTEN } },
    {
      provide: AUTHENTICATE_REQUEST,
      useValue: {
        execute: async (headers: Headers) => {
          const id = headers.get("cookie")
          if (!id || !accounts.rows.has(id)) throw new UnauthenticatedError()
          return { id }
        },
      },
    },
  ]

  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [SharedModule, AccountModule],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(ACCOUNT_ERROR_RESPONSES),
      },
    ],
  })
    .overrideProvider(ACCOUNT_REPOSITORY)
    .useValue(accounts)
    .compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterEach(async () => {
  await app.close()
})

async function send(
  account: string | null,
  method: string,
  path: string,
  { body, type = "application/json" }: { body?: string; type?: string } = {}
) {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: {
      ...(account && { cookie: account }),
      ...(body !== undefined && { "content-type": type }),
    },
    ...(body !== undefined && { body }),
  })
  const text = await response.text()
  return {
    status: response.status,
    body: text ? JSON.parse(text) : null,
    cookies: response.headers.getSetCookie(),
  }
}

const read = (account: string | null) => send(account, "GET", "/me/account")
const remove = (account: string | null) => send(account, "DELETE", "/me")
const confirm = (account: string, request: unknown) =>
  send(account, "DELETE", "/me", { body: JSON.stringify(request) })

function stateOf({ rows, closed, removed }: InMemoryAccounts) {
  return structuredClone({ rows, closed, removed, images })
}

describe("GET /me/account (UC-04)", () => {
  it("answers the e-mail, the way to sign in and the player of each group", async () => {
    accounts.add("ana", { signInMethod: "google", players: [PLAYER] })

    const { status, body } = await read("ana")

    expect(status).toBe(200)
    expect(accountSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      id: "ana",
      email: "ana@example.com",
      signInMethod: "google",
      players: [
        {
          group: refOf(RACHA),
          player: {
            id: PLAYER.player.id,
            name: "Ana",
            nickname: null,
            avatarUrl: "https://api.test/uploads/ana.webp",
          },
        },
      ],
      deletion: { outcome: "free" },
    })
  })

  it.each([
    ["protected", { isProtected: true }, undefined],
    [
      "must_transfer",
      { ownedGroups: [{ ...RACHA, otherActiveMembers: 1 }] },
      [refOf(RACHA)],
    ],
    ["closes_groups", { ownedGroups: [RACHA] }, [refOf(RACHA)]],
    [
      "free",
      { ownedGroups: [{ ...RACHA, isSuspended: true, otherActiveMembers: 3 }] },
      undefined,
    ],
  ])(
    "tells that deleting would be %s (RN-237)",
    async (outcome, extra, groups) => {
      accounts.add("ana", extra)

      expect((await read("ana")).body.deletion).toEqual({
        outcome,
        ...(groups && { groups }),
      })
    }
  )

  it("asks for a session", async () => {
    expect((await read(null)).status).toBe(401)
  })
})

describe("DELETE /me (UC-40)", () => {
  it("asks for a session", async () => {
    expect((await remove(null)).status).toBe(401)
  })

  it.each([
    ["without a group", {}],
    ["of a common member", { players: [PLAYER] }],
    [
      "of the owner of a suspended group with other members",
      { ownedGroups: [{ ...RACHA, isSuspended: true, otherActiveMembers: 3 }] },
    ],
  ])("deletes the account %s and closes no group", async (_who, extra) => {
    accounts.add("ana", extra)
    accounts.add("bia")

    expect(await remove("ana")).toEqual({
      status: 204,
      body: null,
      cookies: FORGOTTEN,
    })
    expect([...accounts.rows.keys()]).toEqual(["bia"])
    expect(accounts.closed).toEqual([])
    expect((await read("ana")).status).toBe(401)
  })

  it("removes the players and then deletes the photos (RN-235)", async () => {
    accounts.add("ana", { players: [PLAYER] })

    await remove("ana")

    expect(accounts.removed).toEqual([PLAYER.player.id])
    expect([...images]).toEqual(["bia.webp"])
  })

  it("cancels the attendance of the account that is deleted (RN-239)", async () => {
    accounts.add("ana", { players: [PLAYER] })

    await remove("ana")

    expect(canceled).toEqual(["ana"])
  })

  it("keeps the account when its attendance cannot be canceled (RN-239)", async () => {
    accounts.add("ana", { players: [PLAYER] })
    const before = stateOf(accounts)
    gamesFailure = new Error("refused")

    const { status, cookies } = await remove("ana")

    expect(status).toBe(500)
    expect(cookies).toEqual([])
    expect(stateOf(accounts)).toEqual(before)
    expect([...images]).toEqual(["ana.webp", "bia.webp"])
  })

  it("closes the groups of an owner who is alone in them (RN-238)", async () => {
    accounts.add("ana", { ownedGroups: [RACHA, PELADA] })

    expect((await remove("ana")).status).toBe(204)
    expect(accounts.closed).toEqual([RACHA.id, PELADA.id])
  })

  it.each([
    [
      [{ ...RACHA, otherActiveMembers: 1 }, PELADA],
      [refOf(RACHA)],
      "Passe o Racha do Bolinha para outra pessoa antes de excluir a conta.",
    ],
    [
      [
        { ...RACHA, otherActiveMembers: 1 },
        { ...PELADA, otherActiveMembers: 2 },
      ],
      [refOf(RACHA), refOf(PELADA)],
      "Passe o Racha do Bolinha e o Pelada para outra pessoa antes de excluir a conta.",
    ],
  ])(
    "refuses the owner with other members, naming the groups (RN-237)",
    async (ownedGroups, groups, message) => {
      accounts.add("ana", { ownedGroups, players: [PLAYER] })
      const before = stateOf(accounts)

      const { status, body, cookies } = await remove("ana")

      expect(status).toBe(409)
      expect(ownerMustTransferGroupErrorSchema.parse(body)).toEqual(body)
      expect(body).toEqual({
        code: "owner_must_transfer_group",
        message,
        details: { groups },
      })
      expect(cookies).toEqual([])
      expect(stateOf(accounts)).toEqual(before)
    }
  )

  it("refuses the superadmin, who the log needs (RN-234)", async () => {
    accounts.add("ana", { isProtected: true })
    const before = stateOf(accounts)

    expect(await remove("ana")).toEqual({
      status: 409,
      body: {
        code: "superadmin_is_protected",
        message: "Esta conta não pode ser excluída por aqui.",
      },
      cookies: [],
    })
    expect(stateOf(accounts)).toEqual(before)
  })

  it("decides by what it finds under the locks, not by an earlier reading", async () => {
    accounts.add("ana", { ownedGroups: [RACHA] })
    accounts.beforeLock = () =>
      accounts.add("ana", {
        ownedGroups: [{ ...RACHA, otherActiveMembers: 1 }],
      })

    expect((await remove("ana")).status).toBe(409)
    expect(accounts.closed).toEqual([])
  })

  it.each(["closeGroups", "removePlayers", "erase"] as const)(
    "keeps the photos and the session when %s fails",
    async (step) => {
      accounts.add("ana", { ownedGroups: [RACHA], players: [PLAYER] })
      accounts.failOn = step

      const { status, cookies } = await remove("ana")

      expect(status).toBe(500)
      expect(cookies).toEqual([])
      expect([...images]).toEqual(["ana.webp", "bia.webp"])
    }
  )

  it("deletes what the screen showed", async () => {
    accounts.add("ana", { ownedGroups: [RACHA] })

    const { status } = await confirm("ana", {
      accountId: "ana",
      closingGroupIds: [RACHA.id],
    })

    expect(status).toBe(204)
    expect(accounts.closed).toEqual([RACHA.id])
  })

  it.each([
    ["another account signed in", { accountId: "bia", closingGroupIds: [] }],
    ["a group was born", { accountId: "ana", closingGroupIds: [] }],
  ])("changes nothing when, since the screen opened, %s", async (_, shown) => {
    accounts.add("ana", { ownedGroups: [RACHA], players: [PLAYER] })
    accounts.add("bia")
    const before = stateOf(accounts)

    expect(await confirm("ana", shown)).toEqual({
      status: 409,
      body: {
        code: "account_deletion_changed",
        message:
          "Sua conta mudou desde que você abriu esta tela. Confere de novo.",
      },
      cookies: [],
    })
    expect(stateOf(accounts)).toEqual(before)
  })

  it.each([
    ["{}", "application/json"],
    ["null", "application/json"],
    ["{", "application/json"],
    ['{"accountId":"ana"}', "application/json"],
    ['{"accountId":"ana","closingGroupIds":"x"}', "application/json"],
    ['{"accountId":"ana","closingGroupIds":[]}', "text/plain"],
    ["accountId=ana", "application/x-www-form-urlencoded"],
  ])(
    "never deletes with a body that it cannot read: %s as %s",
    async (body, type) => {
      accounts.add("ana")

      const { status } = await send("ana", "DELETE", "/me", { body, type })

      expect(status).toBe(400)
      expect([...accounts.rows.keys()]).toEqual(["ana"])
    }
  )

  it("answers 503 when the turn does not come", async () => {
    accounts.add("ana")
    accounts.isBusy = true

    expect(await remove("ana")).toEqual({
      status: 503,
      body: {
        code: "account_busy",
        message: "Muita coisa mudando na sua conta agora. Tenta de novo.",
      },
      cookies: [],
    })
  })
})
