import { Global, Module, type INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { apiErrorSchema, memberListSchema, memberSchema } from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { DATABASE } from "../../db/database.js"
import { DomainErrorFilter } from "../../http/domain-error.filter.js"
import { AUTHENTICATE_REQUEST } from "../../kernel/authenticate-request.js"
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from "../../kernel/domain-error.js"
import { AUTHORIZE_GROUP_MEMBER } from "../../kernel/group-access.js"
import { hasMinimumRole, type GroupRole } from "../../kernel/group-role.js"
import { IMAGE_STORE } from "../../kernel/image-store.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import {
  MEMBER_REPOSITORY,
  type MemberActionRef,
  type MemberRecord,
  type MemberRepository,
  type MembersInAction,
  type MembersInTransfer,
} from "./application/ports/member-repository.js"
import type { MemberAuditEntry } from "./domain/member-audit.js"
import { MembersBusyError } from "./domain/member-errors.js"
import type { LinkedPlayer } from "./domain/member.js"
import { MembersModule } from "./members.module.js"
import { MEMBER_ERROR_RESPONSES } from "./presentation/member-error-responses.js"

const UNKNOWN_ID = "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e"

interface Row {
  id: string
  groupId: string
  userId: string
  role: GroupRole
  status: "active" | "pending" | "declined"
  player: LinkedPlayer | null
}

type LogLine = MemberAuditEntry & { groupId: string; actorId?: string }

const ids = new Map<string, string>()
const accountNames = new Map<string, string>()

/** The same made-up UUID for the same name. */
function idOf(name: string): string {
  const known =
    ids.get(name) ??
    `3f0c2b1e-8a4d-4c6f-9b7e-${String(ids.size + 1).padStart(12, "0")}`
  ids.set(name, known)
  return known
}

class InMemoryMembers implements MemberRepository {
  rows: Row[] = []
  log: LogLine[] = []
  isBusy = false
  /** What another request does between the guard and the lock. */
  beforeLock: () => void = () => undefined

  add(userId: string, role: GroupRole, extra: Partial<Row> = {}) {
    this.rows.push({
      id: idOf(`member ${userId} ${extra.groupId ?? "racha"}`),
      groupId: "racha",
      userId,
      role,
      status: "active",
      player: {
        id: idOf(`player ${userId}`),
        name: `Jogador ${userId}`,
        nickname: null,
        avatarKey: `${userId}.webp`,
      },
      ...extra,
    })
  }

  active(groupId: string) {
    return this.rows.filter(
      (row) => row.groupId === groupId && row.status === "active"
    )
  }

  async list(groupId: string) {
    return this.active(groupId).map(view)
  }

  async act<Result>(
    { groupId, actorId, targetId }: MemberActionRef,
    work: (members: MembersInAction) => Promise<Result>
  ) {
    if (this.isBusy) throw new MembersBusyError()
    this.beforeLock()
    const find = (memberId: string) =>
      this.active(groupId).find(({ id }) => id === memberId) ?? null
    const row = (memberId: string) => {
      const found = find(memberId)
      if (!found) throw new Error("No such member")
      return found
    }
    const actor = structuredClone(find(actorId))
    return work({
      actor,
      target: structuredClone(find(targetId)),
      find: async (memberId) => view(row(memberId)),
      changeRole: async (memberId, role) => {
        row(memberId).role = role
      },
      delete: async (memberId) => {
        this.rows = this.rows.filter(({ id }) => id !== memberId)
      },
      unlinkPlayer: async (userId) => {
        const linked = this.active(groupId).find((it) => it.userId === userId)
        const playerId = linked?.player?.id ?? null
        if (linked) linked.player = null
        return playerId
      },
      record: async (entry) => {
        this.log.push({ ...entry, groupId, actorId: actor?.userId })
      },
    })
  }

  transfer<Result>(
    ref: MemberActionRef,
    work: (members: MembersInTransfer) => Promise<Result>
  ) {
    return this.act(ref, (members) =>
      work({
        ...members,
        readTargetOwnership: async () => ({
          ownedGroups: this.rows.filter(
            ({ userId, role }) =>
              userId === members.target?.userId && role === "owner"
          ).length,
          maxGroupsOwned: 1,
        }),
      })
    )
  }

  roles() {
    return Object.fromEntries(
      this.active("racha").map(({ userId, role }) => [userId, role])
    )
  }

  snapshot() {
    return structuredClone([this.rows, this.log])
  }
}

/** Leaks the row on purpose: the schema is what must hold it back. */
function view(row: Row): MemberRecord {
  return {
    ...row,
    accountName: accountNames.get(row.userId) ?? `Conta ${row.userId}`,
    email: `${row.userId}@example.com`,
    player: row.player && { ...row.player, elo: 1200, skill: "high" },
  } as MemberRecord
}

let members: InMemoryMembers
let app: INestApplication
let url: string

beforeEach(async () => {
  accountNames.clear()
  members = new InMemoryMembers()
  members.add("pedro", "player")
  members.add("mila", "moderator")
  members.add("ana", "admin")
  members.add("alex", "admin")
  members.add("olga", "owner")
  members.add("caio", "player", { player: null })
  members.add("paula", "player", { status: "pending" })
  members.add("davi", "player", { status: "declined" })
  members.add("ana", "owner", { groupId: "other" })
  members.add("fora", "player", { groupId: "other" })

  const shared = [
    { provide: DATABASE, useValue: null },
    {
      provide: IMAGE_STORE,
      useValue: { urlOf: (key: string) => `http://api.test/uploads/${key}` },
    },
    {
      provide: AUTHENTICATE_REQUEST,
      useValue: {
        execute: async (headers: Headers) => {
          const id = headers.get("cookie")
          if (!id) throw new UnauthenticatedError()
          return { id, name: null, email: `${id}@example.com`, image: null }
        },
      },
    },
    {
      provide: AUTHORIZE_GROUP_MEMBER,
      useValue: {
        execute: async (input: {
          slug: string
          userId: string
          minimumRole: GroupRole
        }) => {
          const row = members
            .active(input.slug)
            .find(({ userId }) => userId === input.userId)
          if (!row) throw new NotFoundError()
          if (!hasMinimumRole(row.role, input.minimumRole)) {
            throw new ForbiddenError()
          }
          return {
            groupId: row.groupId,
            slug: input.slug,
            memberId: row.id,
            role: row.role,
          }
        },
      },
    },
  ]

  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [SharedModule, MembersModule],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(MEMBER_ERROR_RESPONSES),
      },
    ],
  })
    .overrideProvider(MEMBER_REPOSITORY)
    .useValue(members)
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
  body?: unknown
) {
  const response = await fetch(`${url}/groups/racha${path}`, {
    method,
    headers: {
      ...(account && { cookie: account }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

const memberId = (userId: string, group = "racha") =>
  idOf(`member ${userId} ${group}`)

type Act = (account: string | null, target: string) => ReturnType<typeof send>

const changeRole =
  (role: string): Act =>
  (account, target) =>
    send(account, "PATCH", `/members/${target}`, { role })
const remove: Act = (account, target) =>
  send(account, "DELETE", `/members/${target}`)
const unlink: Act = (account, target) =>
  send(account, "DELETE", `/members/${target}/player`)
const transfer: Act = (account, target) =>
  send(account, "POST", "/ownership-transfer", { memberId: target })

const ADMIN_ACTIONS: [string, Act][] = [
  ["PATCH /members/:id", changeRole("moderator")],
  ["DELETE /members/:id", remove],
  ["DELETE /members/:id/player", unlink],
]
const EVERY_ACTION: [string, Act][] = [
  ...ADMIN_ACTIONS,
  ["POST /ownership-transfer", transfer],
]

const FORBIDDEN = { status: 403, body: { code: "forbidden" } }
const PROTECTED = {
  status: 409,
  body: {
    code: "owner_is_protected",
    message:
      "Não dá para alterar nem remover o dono. Antes, essa pessoa precisa passar o grupo.",
  },
}
const ONLY_OWNER = {
  status: 403,
  body: {
    code: "only_owner_manages_admins",
    message: "Só o dono mexe em admins.",
  },
}

describe("GET members", () => {
  it.each([
    [null, 401],
    ["stranger", 404],
    ["paula", 404],
    ["fora", 404],
    ["pedro", 200],
    ["mila", 200],
    ["ana", 200],
    ["olga", 200],
  ])("answers %s with %i", async (account, status) => {
    expect((await send(account, "GET", "/members")).status).toBe(status)
  })

  it("lists only the active ones of the group, from the owner to the players", async () => {
    const { body } = await send("pedro", "GET", "/members")

    expect(memberListSchema.parse(body)).toEqual(body)
    expect(body.members.map(({ name }: { name: string }) => name)).toEqual([
      "Conta olga",
      "Conta alex",
      "Conta ana",
      "Conta mila",
      "Conta caio",
      "Conta pedro",
    ])
    expect(body.members[0]).toEqual({
      id: memberId("olga"),
      name: "Conta olga",
      role: "owner",
      player: {
        id: idOf("player olga"),
        name: "Jogador olga",
        nickname: null,
        avatarUrl: "http://api.test/uploads/olga.webp",
      },
    })
    expect(body.members[4].player).toBeNull()
  })

  it.each(["pedro", "mila", "ana", "olga"])(
    "shows %s no e-mail, account id, attributes or ELO",
    async (account) => {
      const { body } = await send(account, "GET", "/members")

      expect(JSON.stringify(body)).not.toMatch(
        /@|email|accountName|userId|groupId|status|avatarKey|elo|skill/i
      )
    }
  )
})

describe("a huge account name", () => {
  it.each<[string, () => ReturnType<typeof send>]>([
    ["GET members", () => send("ana", "GET", "/members")],
    ["PATCH", () => changeRole("moderator")("olga", memberId("pedro"))],
    ["DELETE player", () => unlink("olga", memberId("pedro"))],
    ["transfer", () => transfer("olga", memberId("pedro"))],
  ])("leaves %s with 200 characters", async (_route, act) => {
    accountNames.set("pedro", "🟡".repeat(50_000))

    const { status, body } = await act()
    const answered = body.members ?? [body]

    expect(status).toBe(200)
    expect(
      answered.find(({ id }: { id: string }) => id === memberId("pedro")).name
    ).toBe("🟡".repeat(200))
  })
})

describe.each(EVERY_ACTION)("%s", (_route, act) => {
  it("is not for who has no session, group or role (RN-001)", async () => {
    const before = members.snapshot()

    for (const [account, status] of [
      [null, 401],
      ["stranger", 404],
      ["paula", 404],
      ["pedro", 403],
      ["mila", 403],
    ] as const) {
      expect((await act(account, memberId("caio"))).status).toBe(status)
    }
    expect(members.snapshot()).toEqual(before)
  })

  it("answers the same 404 to who is not an active member of the group", async () => {
    const before = members.snapshot()
    const unknown = await act("olga", UNKNOWN_ID)

    expect(unknown).toMatchObject({ status: 404, body: { code: "not_found" } })
    for (const target of [
      memberId("fora", "other"),
      memberId("ana", "other"),
      memberId("paula"),
      memberId("davi"),
      idOf("player pedro"),
      "1",
      "%00",
    ]) {
      expect(await act("olga", target)).toEqual(unknown)
    }
    expect(members.snapshot()).toEqual(before)
  })

  it("decides by the role read after the guard", async () => {
    members.beforeLock = () => {
      for (const row of members.active("racha")) row.role = "player"
    }
    expect(await act("olga", memberId("caio"))).toMatchObject(FORBIDDEN)
    expect(members.log).toEqual([])
  })

  it("answers 404 when the actor left the group after the guard", async () => {
    members.beforeLock = () => {
      members.rows = members.rows.filter(({ userId }) => userId !== "olga")
    }
    expect((await act("olga", memberId("caio"))).status).toBe(404)
    expect(members.log).toEqual([])
  })

  it("answers 404 when the target left the group after the guard", async () => {
    members.beforeLock = () => {
      members.rows = members.rows.filter(({ userId }) => userId !== "caio")
    }
    expect((await act("olga", memberId("caio"))).status).toBe(404)
    expect(members.log).toEqual([])
  })

  it("answers 503 when the turn does not come", async () => {
    members.isBusy = true

    expect(await act("olga", memberId("caio"))).toEqual({
      status: 503,
      body: {
        code: "members_busy",
        message: "Muita coisa mudando nos membros agora. Tenta de novo.",
      },
    })
  })
})

describe.each(ADMIN_ACTIONS)("%s, by who may (UC-03)", (_route, act) => {
  it.each([
    ["olga", "olga", PROTECTED],
    ["ana", "olga", PROTECTED],
    ["ana", "ana", ONLY_OWNER],
    ["ana", "alex", ONLY_OWNER],
  ])("refuses %s on %s", async (actor, target, refusal) => {
    const before = members.snapshot()

    expect(await act(actor, memberId(target))).toEqual(refusal)
    expect(members.snapshot()).toEqual(before)
  })

  it.each([
    ["olga", "ana"],
    ["olga", "mila"],
    ["olga", "pedro"],
    ["ana", "mila"],
    ["ana", "pedro"],
  ])("accepts %s on %s", async (actor, target) => {
    expect((await act(actor, memberId(target))).status).toBeLessThan(300)
  })

  it("refuses an admin when the target became one after the guard", async () => {
    members.beforeLock = () => {
      for (const row of members.active("racha")) {
        if (row.userId === "pedro") row.role = "admin"
      }
    }
    expect(await act("ana", memberId("pedro"))).toEqual(ONLY_OWNER)
    expect(members.log).toEqual([])
  })

  it("finds the member whatever the case of the id", async () => {
    const { status } = await act("olga", memberId("pedro").toUpperCase())
    expect(status).toBeLessThan(300)
  })
})

describe("PATCH members/:id", () => {
  it("answers the member and logs the change in the group", async () => {
    const { status, body } = await changeRole("moderator")(
      "ana",
      memberId("pedro")
    )

    expect(status).toBe(200)
    expect(memberSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({ id: memberId("pedro"), role: "moderator" })
    expect(members.log).toEqual([
      {
        groupId: "racha",
        actorId: "ana",
        action: "member_role_changed",
        targetId: memberId("pedro"),
        data: { userId: "pedro", from: "player", to: "moderator" },
      },
    ])
  })

  it("lets only the owner promote to admin", async () => {
    const promote = changeRole("admin")

    expect(await promote("ana", memberId("pedro"))).toEqual(ONLY_OWNER)
    expect(members.roles()["pedro"]).toBe("player")
    expect((await promote("olga", memberId("pedro"))).status).toBe(200)
    expect(members.roles()["pedro"]).toBe("admin")
  })

  it("answers 200 and logs nothing when the role is the same", async () => {
    const { status } = await changeRole("player")("ana", memberId("pedro"))

    expect(status).toBe(200)
    expect(members.log).toEqual([])
  })

  it.each([
    undefined,
    null,
    [],
    {},
    { role: "owner" },
    { role: "ADMIN" },
    { role: ["admin"] },
    { role: null },
  ])("answers 400 to %j and changes nothing", async (request) => {
    const before = members.snapshot()
    const { status, body } = await send(
      "olga",
      "PATCH",
      `/members/${memberId("pedro")}`,
      request
    )

    expect(status).toBe(400)
    expect(apiErrorSchema.parse(body)).toEqual(body)
    expect(members.snapshot()).toEqual(before)
  })

  it("ignores everything but the role", async () => {
    const { status } = await send(
      "ana",
      "PATCH",
      `/members/${memberId("pedro")}`,
      { role: "moderator", groupId: "other", userId: "ana", status: "declined" }
    )

    expect(status).toBe(200)
    expect(members.rows[0]).toMatchObject({
      groupId: "racha",
      userId: "pedro",
      status: "active",
      role: "moderator",
    })
  })
})

describe("DELETE members/:id (RN-154)", () => {
  it("answers 204, logs, and repeating is a 404", async () => {
    expect(await remove("ana", memberId("pedro"))).toEqual({
      status: 204,
      body: null,
    })
    expect(members.roles()).not.toHaveProperty("pedro")
    expect((await remove("ana", memberId("pedro"))).status).toBe(404)
    expect(members.log.map(({ action }) => action)).toEqual(["member_removed"])
  })
})

describe("DELETE members/:id/player", () => {
  it("answers the member without player, and repeating logs nothing more", async () => {
    for (const attempt of ["first", "repeated"]) {
      const { status, body } = await unlink("ana", memberId("pedro"))

      expect([attempt, status]).toEqual([attempt, 200])
      expect(memberSchema.parse(body)).toEqual(body)
      expect(body).toMatchObject({ role: "player", player: null })
    }
    expect(members.log.map(({ action }) => action)).toEqual(["player_unlinked"])
  })
})

describe("POST ownership-transfer (RN-233)", () => {
  it("is only for the owner", async () => {
    expect(await transfer("ana", memberId("ana"))).toMatchObject(FORBIDDEN)
    expect(members.roles()).toMatchObject({ olga: "owner", ana: "admin" })
  })

  it("answers the new owner, and the previous one cannot repeat it", async () => {
    const { status, body } = await transfer("olga", memberId("pedro"))

    expect(status).toBe(200)
    expect(memberSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({ id: memberId("pedro"), role: "owner" })
    expect(members.roles()).toMatchObject({ olga: "admin", pedro: "owner" })

    expect(await transfer("olga", memberId("mila"))).toMatchObject(FORBIDDEN)
    expect(members.log.map(({ action }) => action)).toEqual([
      "ownership_transferred",
    ])
  })

  it("answers 409 for who already owns another group, and changes nothing", async () => {
    const before = members.snapshot()

    expect(await transfer("olga", memberId("ana"))).toEqual({
      status: 409,
      body: {
        code: "already_owns_group",
        message: "Essa pessoa já é dona de outro grupo",
      },
    })
    expect(members.snapshot()).toEqual(before)
  })

  it.each([(id: string) => id, (id: string) => id.toUpperCase()])(
    "changes nothing when the owner is the target (%#)",
    async (spell) => {
      const before = members.snapshot()

      expect(await transfer("olga", spell(memberId("olga")))).toMatchObject({
        status: 200,
        body: { role: "owner" },
      })
      expect(members.snapshot()).toEqual(before)
    }
  )

  it.each([undefined, [], {}, { memberId: "" }, { memberId: [1] }])(
    "answers 400 to %j",
    async (request) => {
      const { status, body } = await send(
        "olga",
        "POST",
        "/ownership-transfer",
        request
      )

      expect(status).toBe(400)
      expect(body.code).toBe("validation_failed")
    }
  )
})
