import {
  groupJoinRequestsSchema,
  joinRequestAnswerSchema,
  myJoinRequestsSchema,
} from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { Email } from "../../kernel/email-sender.js"
import {
  InMemoryInvites,
  type GroupRow,
  type MemberRow,
  type PlayerRow,
} from "../../testing/in-memory-invites.js"
import { startInvitesApp, type InvitesApp } from "../../testing/invites-app.js"
import { randomInviteToken } from "./infrastructure/random-invite-token.js"

const UNKNOWN_ID = "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e"
const ANSWERED = {
  status: 409,
  body: {
    code: "request_already_answered",
    message: "Esse pedido já foi respondido.",
  },
}

let store: InMemoryInvites
let racha: GroupRow
let igor: PlayerRow
let token: string
let emails: Email[]
let deliver: () => Promise<void>
/** The group of each time that the open games were told. */
let told: string[]
let app: InvitesApp

beforeEach(async () => {
  store = new InMemoryInvites()
  token = randomInviteToken()
  racha = store.addGroup("racha", {
    requiresApproval: true,
    invite: { token, expiresAt: new Date(Date.now() + 60_000) },
  })
  for (const id of ["olga", "ana", "mila", "pedro", "nina", "rui"]) {
    store.account(id)
  }
  store.addMember(racha.id, "olga", { role: "owner" })
  store.addMember(racha.id, "ana", { role: "admin" })
  store.addMember(racha.id, "mila", { role: "moderator" })
  store.addMember(racha.id, "pedro")
  igor = store.addPlayer(racha.id, "Igor", { avatarKey: "igor.webp" })
  emails = []
  deliver = async () => undefined
  told = []
  app = await startInvitesApp(
    store,
    {
      send: (email) => {
        emails.push(email)
        return deliver()
      },
    },
    { playersChanged: (groupId) => void told.push(groupId) }
  )
})

afterEach(async () => {
  await app.close()
})

function memberOf(userId: string, group = racha): MemberRow {
  const member = store.member(group.id, userId)
  if (!member) throw new Error(`${userId} is not in the group`)
  return member
}

async function ask(account: string, choice: unknown): Promise<string> {
  const { body } = await app.send(account, "POST", `/invites/${token}/join`, {
    choice,
  })
  expect(body).toEqual({ status: "pending", groupId: racha.id })
  return memberOf(account).id
}

const askFor = (account: string, { id }: PlayerRow) =>
  ask(account, { kind: "existing", playerId: id })
const askAsNew = (account: string) =>
  ask(account, { kind: "new", position: "goalkeeper" })
const listOf = (account: string | null) =>
  app.send(account, "GET", "/groups/racha/join-requests")
const mineOf = (account: string | null) =>
  app.send(account, "GET", "/me/join-requests")
const approve = (account: string | null, id: string) =>
  app.send(account, "POST", `/groups/racha/join-requests/${id}/approve`)
const decline = (account: string | null, id: string) =>
  app.send(account, "POST", `/groups/racha/join-requests/${id}/decline`)

describe("the open games", () => {
  it("are told of a new player, directly or by approval", async () => {
    await approve("ana", await askAsNew("nina"))
    expect(told.splice(0)).toEqual([racha.id])

    racha.requiresApproval = false
    await app.send("rui", "POST", `/invites/${token}/join`, {
      choice: { kind: "new", position: "outfield" },
    })
    expect(told).toEqual([racha.id])
  })
})

describe("GET G/join-requests", () => {
  it.each([
    [null, 401],
    ["rui", 404],
    ["nina", 404],
    ["pedro", 403],
    ["mila", 403],
    ["ana", 200],
    ["olga", 200],
  ])("answers %s with %i (RN-001)", async (account, status) => {
    await askFor("nina", igor)

    expect((await listOf(account)).status).toBe(status)
  })

  it("shows the admin who asks and as whom, and nothing else of the account", async () => {
    const nina = await askFor("nina", igor)
    const rui = await askAsNew("rui")
    const other = store.addGroup("other")
    store.addMember(other.id, "pedro", {
      status: "pending",
      choice: { kind: "new", name: "Pedro", position: "outfield" },
    })

    const { body } = await listOf("ana")

    expect(groupJoinRequestsSchema.parse(body)).toEqual(body)
    expect(body.requests).toEqual([
      {
        id: nina,
        accountName: "Conta nina",
        requestedAt: memberOf("nina").createdAt.toISOString(),
        choice: {
          kind: "existing",
          player: {
            id: igor.id,
            name: "Igor",
            nickname: null,
            position: "outfield",
            avatarUrl: "http://api.test/uploads/igor.webp",
          },
        },
      },
      {
        id: rui,
        accountName: "Conta rui",
        requestedAt: memberOf("rui").createdAt.toISOString(),
        choice: { kind: "new", name: "Conta rui", position: "goalkeeper" },
      },
    ])
  })

  it("cuts a huge account name", async () => {
    store.account("nina", "🟡".repeat(50_000))
    await askFor("nina", igor)

    const { body } = await listOf("ana")

    expect(body.requests[0].accountName).toBe("🟡".repeat(60))
  })

  it("leaves out who was answered", async () => {
    await approve("ana", await askFor("nina", igor))
    await decline("ana", await askAsNew("rui"))

    expect((await listOf("ana")).body).toEqual({ requests: [] })
  })
})

describe("GET /me/join-requests", () => {
  it("asks for a session", async () => {
    expect((await mineOf(null)).status).toBe(401)
  })

  it("shows the person their own requests, and only the identity of the group", async () => {
    await askFor("nina", igor)
    await decline("ana", await askAsNew("rui"))
    const group = {
      name: "Grupo racha",
      emblemUrl: "http://api.test/uploads/emblem.webp",
      accentColor: "#2E0B57",
    }

    const { body } = await mineOf("nina")

    expect(myJoinRequestsSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      requests: [{ groupId: racha.id, status: "pending", group }],
    })
    expect((await mineOf("rui")).body).toEqual({
      requests: [{ groupId: racha.id, status: "declined", group }],
    })
  })

  it("does not depend on the link, which may be gone", async () => {
    await askFor("nina", igor)
    racha.invite = null

    expect((await mineOf("nina")).body.requests).toHaveLength(1)
  })

  it("leaves out a group that is not available, and who is already in", async () => {
    await askFor("nina", igor)
    store.state.groups = [{ ...racha, suspendedAt: new Date() }]

    expect((await mineOf("nina")).body).toEqual({ requests: [] })
    expect((await mineOf("ana")).body).toEqual({ requests: [] })
  })
})

describe.each([
  ["approve", approve],
  ["decline", decline],
])("POST G/join-requests/:id/%s", (_name, answer) => {
  it("is only for admins (RN-001)", async () => {
    const id = await askFor("nina", igor)
    const before = store.snapshot()

    for (const [account, status] of [
      [null, 401],
      ["rui", 404],
      ["nina", 404],
      ["pedro", 403],
      ["mila", 403],
    ] as const) {
      expect([account, (await answer(account, id)).status]).toEqual([
        account,
        status,
      ])
    }
    expect(store.snapshot()).toEqual(before)
    expect(emails).toEqual([])
  })

  it("answers the same 404 to a request of another group, unknown or malformed", async () => {
    const other = store.addGroup("other")
    const { id } = store.addMember(other.id, "nina", {
      status: "pending",
      choice: { kind: "new", name: "Nina", position: "outfield" },
    })
    const before = store.snapshot()

    for (const target of [id, UNKNOWN_ID, igor.id, "1", "%00"]) {
      expect(await answer("ana", target)).toMatchObject({
        status: 404,
        body: { code: "not_found" },
      })
    }
    expect(store.snapshot()).toEqual(before)
  })

  it("is refused once answered, whatever the first answer was", async () => {
    const first = await askFor("nina", igor)
    await approve("olga", first)
    const second = await askAsNew("rui")
    await decline("olga", second)
    const before = store.snapshot()
    emails = []

    for (const id of [first, second]) {
      const { status, body } = await answer("ana", id)
      expect({ status, body }).toEqual(ANSWERED)
    }
    expect(store.snapshot()).toEqual(before)
    expect(emails).toEqual([])
  })

  it("tells the person and the log only once when a second admin answers", async () => {
    const id = await askFor("nina", igor)

    expect((await answer("ana", id)).status).toBe(200)
    expect(await answer("olga", id)).toMatchObject(ANSWERED)
    expect(emails).toHaveLength(1)
    expect(store.state.log).toHaveLength(1)
  })

  it.each([
    ["the role", 403, () => (memberOf("ana").role = "player")],
    [
      "the place in the group",
      404,
      () => (memberOf("ana").status = "declined"),
    ],
  ])(
    "changes nothing when the admin loses %s meanwhile",
    async (_what, status, change) => {
      const id = await askFor("nina", igor)
      store.beforeLock = change

      expect((await answer("ana", id)).status).toBe(status)
      expect(memberOf("nina").status).toBe("pending")
      expect(store.state.log).toEqual([])
      expect(emails).toEqual([])
    }
  )

  it.each([
    ["fails", () => Promise.reject(new Error("nina@example.com refused"))],
    ["never ends", () => new Promise<void>(() => undefined)],
  ])("does not depend on an email that %s", async (_what, delivery) => {
    deliver = delivery

    const { status, body } = await answer("ana", await askFor("nina", igor))

    expect(status).toBe(200)
    expect(joinRequestAnswerSchema.parse(body)).toEqual(body)
    expect(memberOf("nina").status).toBe(body.status)
  })

  it("answers 503 when the turn does not come, without an email", async () => {
    const id = await askFor("nina", igor)
    store.isBusy = true

    expect(await answer("ana", id)).toMatchObject({
      status: 503,
      body: { code: "invite_busy" },
    })
    expect(emails).toEqual([])
  })
})

describe("the approval", () => {
  it("links the player as it is, gives access and logs", async () => {
    const before = { ...igor }
    const id = await askFor("nina", igor)

    expect(await approve("ana", id)).toMatchObject({
      status: 200,
      body: { status: "active" },
    })
    expect(store.player(igor.id)).toEqual({ ...before, userId: "nina" })
    expect(memberOf("nina")).toMatchObject({
      id,
      status: "active",
      role: "player",
      choice: null,
    })
    expect(store.state.log).toEqual([
      {
        action: "join_approved",
        groupId: racha.id,
        actorId: "ana",
        targetId: id,
        data: { userId: "nina", playerId: igor.id },
      },
    ])
  })

  it("creates who is new with the name of the request and the ELO of now", async () => {
    const id = await askAsNew("nina")
    store.account("nina", "Outro nome")
    racha.initialElo = 1500

    await approve("ana", id)

    expect(store.state.players.at(-1)).toMatchObject({
      userId: "nina",
      name: "Conta nina",
      position: "goalkeeper",
      elo: 1500,
      skill: "medium",
    })
  })

  it("emails the address of the group (P12)", async () => {
    await approve("ana", await askFor("nina", igor))

    expect(emails).toEqual([
      {
        to: "nina@example.com",
        subject: "Você entrou no grupo Grupo racha",
        text: expect.stringContaining("https://app.test/g/racha"),
      },
    ])
  })
})

describe("the refusal (RN-231)", () => {
  it("lets go of the player, gives no access and logs", async () => {
    const id = await askFor("nina", igor)

    expect(await decline("ana", id)).toMatchObject({
      status: 200,
      body: { status: "declined" },
    })
    expect(store.player(igor.id).userId).toBeNull()
    expect(store.state.log).toMatchObject([
      {
        action: "join_declined",
        targetId: id,
        data: { userId: "nina", playerId: igor.id },
      },
    ])
    await askFor("rui", igor)
  })

  it("logs no player for who asked to be new", async () => {
    await decline("ana", await askAsNew("nina"))

    expect(store.state.log).toMatchObject([
      { data: { userId: "nina", playerId: null } },
    ])
  })

  it("emails without the address of the group (P12)", async () => {
    await decline("ana", await askFor("nina", igor))

    expect(emails).toHaveLength(1)
    expect(emails[0]?.to).toBe("nina@example.com")
    expect(emails[0]?.text).toContain("não aprovou")
    expect(JSON.stringify(emails)).not.toContain("app.test")
  })

  it("lets the person ask again, as a request that the old answer does not reach", async () => {
    const first = await askFor("nina", igor)
    await decline("ana", first)

    const second = await askAsNew("nina")

    expect(second).not.toBe(first)
    expect((await approve("olga", first)).status).toBe(404)
    expect(memberOf("nina").status).toBe("pending")
    expect((await mineOf("nina")).body.requests).toHaveLength(1)
    expect((await approve("olga", second)).status).toBe(200)
  })
})
