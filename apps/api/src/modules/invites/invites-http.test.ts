import {
  groupInviteSchema,
  inviteOptionsSchema,
  joinGroupResultSchema,
} from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  InMemoryInvites,
  type GroupRow,
  type PlayerRow,
} from "../../testing/in-memory-invites.js"
import { startInvitesApp, type InvitesApp } from "../../testing/invites-app.js"
import { randomInviteToken } from "./infrastructure/random-invite-token.js"
import { INVITE_ACCOUNT_LIMIT } from "./presentation/invites.controller.js"

const DAY_MS = 24 * 60 * 60 * 1000
const EXPIRED = {
  status: 410,
  body: {
    code: "invite_expired",
    message: "Convite expirado, peça um novo ao organizador",
  },
}
const UNAVAILABLE = {
  status: 410,
  body: { code: "group_unavailable", message: "Este grupo está indisponível." },
}
const CLAIMED = { status: 409, body: { code: "player_already_claimed" } }
const RULES_CHANGED = { status: 409, body: { code: "rules_changed" } }

let store: InMemoryInvites
let racha: GroupRow
let igor: PlayerRow
let token: string
let app: InvitesApp

beforeEach(async () => {
  store = new InMemoryInvites()
  token = randomInviteToken()
  racha = store.addGroup("racha", {
    invite: { token, expiresAt: new Date(Date.now() + DAY_MS) },
  })
  for (const id of ["olga", "ana", "mila", "pedro", "nina", "rui"]) {
    store.account(id)
  }
  for (const [userId, role] of [
    ["olga", "owner"],
    ["ana", "admin"],
    ["mila", "moderator"],
    ["pedro", "player"],
  ] as const) {
    store.addMember(racha.id, userId, { role })
    store.addPlayer(racha.id, `Jogador ${userId}`, { userId })
  }
  igor = store.addPlayer(racha.id, "Igor", {
    nickname: "Igão",
    avatarKey: "igor.webp",
  })
  app = await startInvitesApp(store)
})

afterEach(async () => {
  await app.close()
})

const existing = (playerId: string, acceptedRulesVersion?: number) => ({
  choice: { kind: "existing", playerId },
  acceptedRulesVersion,
})
const asNew = (position = "outfield", acceptedRulesVersion?: number) => ({
  choice: { kind: "new", position },
  acceptedRulesVersion,
})
const join = (account: string | null, body: unknown, link = token) =>
  app.send(account, "POST", `/invites/${link}/join`, body)
const options = (account: string | null, link = token) =>
  app.send(account, "GET", `/invites/${link}/options`)
const namesIn = ({ body }: { body: { players: { name: string }[] } }) =>
  body.players.map(({ name }) => name)
const playersOf = (userId: string) =>
  store.state.players.filter((row) => row.userId === userId)

describe("the invite of the group (RN-154)", () => {
  it.each(["GET", "POST"])("%s is only for admins (RN-001)", async (method) => {
    const before = store.snapshot()
    for (const [account, status] of [
      [null, 401],
      ["nina", 404],
      ["pedro", 403],
      ["mila", 403],
    ] as const) {
      const answer = await app.send(account, method, "/groups/racha/invite")
      expect([account, answer.status]).toEqual([account, status])
      expect(JSON.stringify(answer.body)).not.toContain(token)
    }
    expect(store.snapshot()).toEqual(before)
  })

  it("reads the same link again, without changing it", async () => {
    for (const account of ["ana", "olga"]) {
      const { status, body } = await app.send(
        account,
        "GET",
        "/groups/racha/invite"
      )
      expect(status).toBe(200)
      expect(body).toEqual({
        invite: { token, expiresAt: racha.invite?.expiresAt.toISOString() },
      })
    }
  })

  it.each([
    ["there never was one", () => null],
    ["it expired", () => ({ token, expiresAt: new Date(Date.now() - 1) })],
  ])("reads none when %s, and creates none", async (_when, invite) => {
    racha.invite = invite()

    const { status, body } = await app.send(
      "ana",
      "GET",
      "/groups/racha/invite"
    )

    expect({ status, body }).toEqual({ status: 200, body: { invite: null } })
    expect(racha.invite?.token).toBe(invite()?.token)
    expect(store.state.log).toEqual([])
  })

  it("replaces the link for 7 days, and the previous one expires (P11)", async () => {
    const before = Date.now()
    const { status, body } = await app.send(
      "ana",
      "POST",
      "/groups/racha/invite"
    )

    expect(status).toBe(200)
    const { invite } = groupInviteSchema.parse(body)
    expect(invite?.token).not.toBe(token)
    const validity = Date.parse(invite?.expiresAt ?? "") - before
    expect(validity).toBeGreaterThanOrEqual(7 * DAY_MS)
    expect(validity).toBeLessThan(7 * DAY_MS + 60_000)
    expect(await options("nina")).toMatchObject(EXPIRED)
    expect(await join("nina", existing(igor.id))).toMatchObject(EXPIRED)
    expect((await options("nina", invite?.token)).status).toBe(200)
  })

  it("logs the replacement without the link", async () => {
    await app.send("ana", "POST", "/groups/racha/invite")

    expect(store.state.log).toEqual([
      {
        action: "invite_generated",
        groupId: racha.id,
        actorId: "ana",
        targetId: racha.id,
        data: {},
      },
    ])
  })

  it.each([
    ["lost the role", 403, () => (memberOf("ana").role = "player")],
    ["left the group", 404, () => (memberOf("ana").status = "declined")],
  ])("does not replace for who %s meanwhile", async (_what, status, change) => {
    store.beforeLock = change

    expect((await app.send("ana", "POST", "/groups/racha/invite")).status).toBe(
      status
    )
    expect(racha.invite?.token).toBe(token)
  })
})

function memberOf(userId: string) {
  const member = store.member(racha.id, userId)
  if (!member) throw new Error(`${userId} is not in the group`)
  return member
}

describe("a link that does not work", () => {
  const ROUTES = [
    [
      "GET /invites/:token",
      (link: string) => app.send(null, "GET", `/invites/${link}`),
    ],
    ["GET options", (link: string) => options("nina", link)],
    ["POST join", (link: string) => join("nina", existing(igor.id), link)],
  ] as const

  describe.each(ROUTES)("%s", (_route, open) => {
    it("is expired when unknown, replaced or past its date", async () => {
      expect(await open(randomInviteToken())).toMatchObject(EXPIRED)
      racha.invite = { token, expiresAt: new Date() }
      expect(await open(token)).toMatchObject(EXPIRED)

      const { status } = await app.send("ana", "POST", "/groups/racha/invite")
      expect(status).toBe(200)
      expect(await open(token)).toMatchObject(EXPIRED)
    })

    it.each(["x", "%00", "'%20or%201=1", "a".repeat(5000)])(
      "is expired without a query when malformed: %.20s",
      async (link) => {
        const { status, body } = await open(link)

        expect({ status, body }).toEqual(EXPIRED)
        expect(store.tokensLookedUp).toEqual([])
      }
    )

    describe.each([
      ["suspended (RN-205)", { suspendedAt: new Date() }],
      ["closed (RN-238)", { closedAt: new Date() }],
    ])("of a group %s", (_what, change) => {
      it.each([
        ["valid", new Date(Date.now() + 60_000)],
        ["past its date", new Date(0)],
      ])(
        "is unavailable while %s, without a reason or a name",
        async (_when, expiresAt) => {
          store.state.groups = [
            { ...racha, ...change, invite: { token, expiresAt } },
          ]

          const { status, body } = await open(token)

          expect({ status, body }).toEqual(UNAVAILABLE)
        }
      )

      it("is expired when it was replaced", async () => {
        store.state.groups = [{ ...racha, ...change }]

        expect(await open(randomInviteToken())).toMatchObject(EXPIRED)
      })
    })
  })
})

describe("the answers with the link", () => {
  it.each([
    ["the group", () => app.send(null, "GET", `/invites/${token}`)],
    ["a refusal by the guard", () => options(null)],
    ["an expired link", () => options("nina", "x")],
    ["the options", () => options("nina")],
    ["the entry", () => join("nina", existing(igor.id))],
    ["the link itself", () => app.send("ana", "GET", "/groups/racha/invite")],
  ])("are never stored, indexed or sent elsewhere: %s", async (_what, send) => {
    const { headers } = await send()

    expect(headers.get("cache-control")).toBe("private, no-store")
    expect(headers.get("x-robots-tag")).toBe("noindex, nofollow")
    expect(headers.get("referrer-policy")).toBe("no-referrer")
  })
})

describe("GET /invites/:token", () => {
  it("shows only the identity of the group, without a session", async () => {
    const { status, body } = await app.send(null, "GET", `/invites/${token}`)

    expect({ status, body }).toEqual({
      status: 200,
      body: {
        name: "Grupo racha",
        emblemUrl: "http://api.test/uploads/emblem.webp",
        accentColor: "#2E0B57",
      },
    })
  })

  it("shows a group without emblem and color", async () => {
    store.state.groups = [{ ...racha, emblemKey: null, accentColor: null }]

    const { status, body } = await app.send(null, "GET", `/invites/${token}`)

    expect({ status, body }).toEqual({
      status: 200,
      body: { name: "Grupo racha", emblemUrl: null, accentColor: null },
    })
  })

  it("keeps working when the address of the group changes", async () => {
    store.state.groups = [{ ...racha, slug: "outro" }]

    expect((await app.send(null, "GET", `/invites/${token}`)).status).toBe(200)
    expect((await join("nina", existing(igor.id))).body).toEqual({
      status: "active",
      slug: "outro",
    })
  })
})

describe("GET options", () => {
  it("asks for a session", async () => {
    expect((await options(null)).status).toBe(401)
  })

  it("shows a visitor the free players and the rules, and nothing else", async () => {
    racha.rules = { contentMd: "# Regras", version: 3 }

    const { status, body } = await options("nina")

    expect(status).toBe(200)
    expect(inviteOptionsSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      situation: "visitor",
      group: {
        name: "Grupo racha",
        emblemUrl: "http://api.test/uploads/emblem.webp",
        accentColor: "#2E0B57",
      },
      players: [
        {
          id: igor.id,
          name: "Igor",
          nickname: "Igão",
          position: "outfield",
          avatarUrl: "http://api.test/uploads/igor.webp",
        },
      ],
      rules: { contentMd: "# Regras", version: 3 },
    })
  })

  it("shows no rules to a visitor when they were cleared (RN-017)", async () => {
    racha.rules = { contentMd: "", version: 4 }

    const { body } = await options("nina")

    expect(inviteOptionsSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({ situation: "visitor", rules: null })
  })

  it("lists in the Portuguese order, the inactive ones too", async () => {
    store.addPlayer(racha.id, "Zeca")
    store.addPlayer(racha.id, "Átila", { status: "inactive" })
    store.addPlayer(store.addGroup("other").id, "De fora")

    expect(namesIn(await options("nina"))).toEqual(["Átila", "Igor", "Zeca"])
  })

  it("leaves out who was requested, until the request is declined (RN-231)", async () => {
    racha.requiresApproval = true
    await join("nina", existing(igor.id))
    expect(namesIn(await options("rui"))).toEqual([])

    Object.assign(memberOf("nina"), { status: "declined", choice: null })
    expect(namesIn(await options("rui"))).toEqual(["Igor"])
    expect(await options("nina")).toMatchObject({
      body: { situation: "visitor", players: [{ name: "Igor" }] },
    })
  })

  it("takes the member with a player straight to the group", async () => {
    racha.rules = { contentMd: "# Regras", version: 3 }

    const { body } = await options("pedro")

    expect(body).toEqual({
      situation: "member",
      slug: "racha",
      group: expect.any(Object),
    })
  })

  it("shows the member without a player the list, without the rules (RN-232)", async () => {
    racha.rules = { contentMd: "# Regras", version: 3 }
    playersOf("pedro").forEach((row) => (row.userId = null))

    const { body } = await options("pedro")

    expect(Object.keys(body).sort()).toEqual(["group", "players", "situation"])
    expect(body.situation).toBe("member_without_player")
    expect(namesIn({ body })).toEqual(["Igor", "Jogador pedro"])
  })

  it("shows who waits only the situation", async () => {
    racha.requiresApproval = true
    await join("nina", existing(igor.id))

    expect((await options("nina")).body).toEqual({
      situation: "pending",
      groupId: racha.id,
      group: expect.any(Object),
    })
  })
})

describe("POST join without approval", () => {
  it("asks for a session", async () => {
    expect((await join(null, existing(igor.id))).status).toBe(401)
  })

  it("links the player, changing nothing else in it, and logs", async () => {
    const before = { ...igor }

    const { status, body } = await join("nina", existing(igor.id))

    expect(status).toBe(200)
    expect(joinGroupResultSchema.parse(body)).toEqual(body)
    expect(body).toEqual({ status: "active", slug: "racha" })
    expect(store.player(igor.id)).toEqual({ ...before, userId: "nina" })
    const member = memberOf("nina")
    expect(member).toMatchObject({ role: "player", status: "active" })
    expect(store.state.log).toEqual([
      {
        action: "member_joined",
        groupId: racha.id,
        actorId: "nina",
        targetId: member.id,
        data: { userId: "nina", playerId: igor.id },
      },
    ])
  })

  it("creates who is new with the name of the account and the initial ELO", async () => {
    racha.initialElo = 1500

    expect((await join("nina", asNew("goalkeeper"))).status).toBe(200)
    expect(playersOf("nina")).toEqual([
      expect.objectContaining({
        groupId: racha.id,
        name: "Conta nina",
        nickname: null,
        position: "goalkeeper",
        elo: 1500,
        skill: "medium",
        status: "active",
      }),
    ])
  })

  it.each([
    ["🟡".repeat(60), "🟡".repeat(60)],
    ["🟡".repeat(61), "🟡".repeat(60)],
    ["a".repeat(50_000), "a".repeat(60)],
    ["\u200b  Nina", "Nina"],
  ])("cuts the name of the account at 60 (RN-230)", async (name, expected) => {
    store.account("nina", name)

    expect((await join("nina", asNew())).status).toBe(200)
    expect(playersOf("nina").map((row) => row.name)).toEqual([expected])
  })

  it.each(["", "   ", "\u200b\u2800"])(
    "asks the name before any choice when the account has %j",
    async (name) => {
      store.account("nina", name)
      const before = store.snapshot()

      for (const choice of [existing(igor.id), asNew()]) {
        expect(await join("nina", choice)).toMatchObject({
          status: 409,
          body: { code: "account_name_required" },
        })
      }
      expect(store.snapshot()).toEqual(before)
    }
  )

  it("refuses a player that someone has just taken (RN-153)", async () => {
    await join("nina", existing(igor.id))

    expect(await join("rui", existing(igor.id))).toMatchObject(CLAIMED)
    expect(store.player(igor.id).userId).toBe("nina")
    expect(store.member(racha.id, "rui")).toBeNull()
  })

  it("gives one answer for a player with an account, deleted or of another group", async () => {
    const outsider = store.addPlayer(store.addGroup("other").id, "De fora")
    const [taken] = playersOf("pedro")
    const before = store.snapshot()

    const answers = []
    for (const id of [taken?.id, outsider.id, crypto.randomUUID()]) {
      const { status, body } = await join("nina", existing(String(id)))
      answers.push({ status, body })
    }

    expect(answers[0]).toMatchObject(CLAIMED)
    expect(answers[1]).toEqual(answers[0])
    expect(answers[2]).toEqual(answers[0])
    expect(store.snapshot()).toEqual(before)
  })

  it("answers a repeated request with the current situation, whatever the choice", async () => {
    await join("nina", existing(igor.id))
    const before = store.snapshot()

    for (const choice of [existing(igor.id), asNew()]) {
      expect(await join("nina", choice)).toMatchObject({
        status: 200,
        body: { status: "active", slug: "racha" },
      })
    }
    expect(store.snapshot()).toEqual(before)
  })

  it("never raises who is already in, nor takes a role from the request", async () => {
    await join("mila", { ...existing(igor.id), role: "owner" })
    await join("nina", { ...existing(igor.id), role: "owner", userId: "rui" })

    expect(memberOf("mila").role).toBe("moderator")
    expect(memberOf("nina").role).toBe("player")
    expect(store.member(racha.id, "rui")).toBeNull()
  })

  it.each([
    undefined,
    [],
    {},
    { choice: { kind: "existing", playerId: "1" } },
    { choice: { kind: "new", position: "bench" } },
    { choice: { kind: "new", position: "outfield" }, acceptedRulesVersion: 0 },
  ])("answers 400 to %j", async (body) => {
    expect(await join("nina", body)).toMatchObject({
      status: 400,
      body: { code: "validation_failed" },
    })
    expect(store.member(racha.id, "nina")).toBeNull()
  })

  it("answers 503 when the turn does not come", async () => {
    store.isBusy = true

    expect(await join("nina", existing(igor.id))).toMatchObject({
      status: 503,
      body: { code: "invite_busy" },
    })
  })
})

describe("what changes before the entry gets its turn", () => {
  it("is the link that was replaced", async () => {
    store.beforeLock = () => {
      racha.invite = { token: randomInviteToken(), expiresAt: new Date(8e12) }
    }
    expect(await join("nina", existing(igor.id))).toMatchObject(EXPIRED)
    expect(store.member(racha.id, "nina")).toBeNull()
  })

  it("is the approval, that also holds for a link sent before (RN-012)", async () => {
    store.beforeLock = () => {
      racha.requiresApproval = true
    }
    expect((await join("nina", existing(igor.id))).body).toEqual({
      status: "pending",
      groupId: racha.id,
    })
    expect(store.player(igor.id).userId).toBeNull()
  })

  it("is the text of the rules", async () => {
    racha.rules = { contentMd: "# Regras", version: 3 }
    store.beforeLock = () => {
      racha.rules = { contentMd: "# Novas", version: 4 }
    }
    expect(await join("nina", existing(igor.id, 3))).toMatchObject(
      RULES_CHANGED
    )
  })

  it.each([
    [false, "active"],
    [true, "pending"],
  ])(
    "is the text of the rules, cleared: enters without accepting (approval: %s)",
    async (requiresApproval, status) => {
      racha.requiresApproval = requiresApproval
      racha.rules = { contentMd: "# Regras", version: 3 }
      store.beforeLock = () => {
        racha.rules = { contentMd: "", version: 4 }
      }

      expect(await join("nina", existing(igor.id, 3))).toMatchObject({
        status: 200,
        body: { status },
      })
      expect(store.state.acks).toEqual([])
      expect(memberOf("nina").rulesSeenVersion).toBeNull()
    }
  )
})

describe("the rules (RN-017)", () => {
  beforeEach(() => {
    racha.rules = { contentMd: "# Regras", version: 3 }
  })

  it.each([undefined, 2, 4])(
    "refuse the version %s, and nothing is saved",
    async (version) => {
      const before = store.snapshot()

      expect(await join("nina", existing(igor.id, version))).toMatchObject(
        RULES_CHANGED
      )
      expect(store.snapshot()).toEqual(before)
    }
  )

  it.each([
    [false, "active"],
    [true, "pending"],
  ])(
    "are accepted together with the entry (approval: %s)",
    async (requiresApproval, status) => {
      racha.requiresApproval = requiresApproval

      expect((await join("nina", existing(igor.id, 3))).body.status).toBe(
        status
      )
      const member = memberOf("nina")
      expect(member).toMatchObject({ status, rulesSeenVersion: 3 })
      expect(store.state.acks).toEqual([{ memberId: member.id, version: 3 }])
    }
  )

  it("have no acceptance in a group that wrote none", async () => {
    racha.rules = null

    expect((await join("nina", existing(igor.id, 3))).status).toBe(200)
    expect(store.state.acks).toEqual([])
    expect(memberOf("nina").rulesSeenVersion).toBeNull()
  })

  it.each([
    [false, undefined, "active"],
    [false, 3, "active"],
    [true, undefined, "pending"],
    [true, 3, "pending"],
  ])(
    "have no acceptance once cleared (approval: %s, accepted version: %s)",
    async (requiresApproval, acceptedVersion, status) => {
      racha.requiresApproval = requiresApproval
      racha.rules = { contentMd: "", version: 4 }

      expect(
        await join("nina", existing(igor.id, acceptedVersion))
      ).toMatchObject({ status: 200, body: { status } })
      expect(store.state.acks).toEqual([])
      expect(memberOf("nina").rulesSeenVersion).toBeNull()
    }
  )

  it("need a new acceptance when written again after being cleared", async () => {
    racha.rules = { contentMd: "# De volta", version: 5 }

    expect(await join("nina", existing(igor.id, 3))).toMatchObject(
      RULES_CHANGED
    )
    expect((await join("nina", existing(igor.id, 5))).status).toBe(200)
    expect(store.state.acks).toMatchObject([{ version: 5 }])
  })
})

describe("the member without a player (RN-232)", () => {
  beforeEach(() => {
    racha.rules = { contentMd: "# Regras", version: 3 }
    racha.requiresApproval = true
    playersOf("mila").forEach((row) => (row.userId = null))
  })

  it("goes straight in, without the rules and the approval", async () => {
    const { id } = memberOf("mila")

    expect((await join("mila", existing(igor.id))).body).toEqual({
      status: "active",
      slug: "racha",
    })
    expect(store.player(igor.id).userId).toBe("mila")
    expect(memberOf("mila")).toMatchObject({ id, role: "moderator" })
    expect(store.state.acks).toEqual([])
    expect(store.state.log).toMatchObject([
      {
        action: "player_claimed",
        targetId: id,
        data: { userId: "mila", playerId: igor.id },
      },
    ])
  })

  it("may be new", async () => {
    expect((await join("mila", asNew())).body.status).toBe("active")
    expect(playersOf("mila").map((row) => row.name)).toEqual(["Conta mila"])
  })

  it("does not take a player that someone requested", async () => {
    await join("nina", existing(igor.id, 3))

    expect(await join("mila", existing(igor.id))).toMatchObject(CLAIMED)
  })
})

describe("POST join with approval (RN-231)", () => {
  beforeEach(() => {
    racha.requiresApproval = true
  })

  it("reserves the player, without linking it or giving access", async () => {
    const { status, body } = await join("nina", existing(igor.id))

    expect({ status, body }).toEqual({
      status: 200,
      body: { status: "pending", groupId: racha.id },
    })
    expect(store.player(igor.id).userId).toBeNull()
    expect(memberOf("nina").choice).toEqual({
      kind: "existing",
      playerId: igor.id,
    })
    expect(await join("rui", existing(igor.id))).toMatchObject(CLAIMED)
    expect((await app.send("nina", "GET", "/groups/racha/invite")).status).toBe(
      404
    )
  })

  it("keeps the name and the position of who is new, without a player yet", async () => {
    const before = store.state.players.length

    await join("nina", asNew("goalkeeper"))

    expect(memberOf("nina").choice).toEqual({
      kind: "new",
      name: "Conta nina",
      position: "goalkeeper",
    })
    expect(store.state.players).toHaveLength(before)
  })

  it("keeps the first choice while there is no answer", async () => {
    await join("nina", existing(igor.id))
    const before = store.snapshot()

    expect((await join("nina", asNew())).body.status).toBe("pending")
    expect(store.snapshot()).toEqual(before)
  })

  it("keeps waiting when the approval is turned off", async () => {
    await join("nina", existing(igor.id))
    racha.requiresApproval = false

    expect((await join("nina", existing(igor.id))).body.status).toBe("pending")
  })
})

describe("the limit per account", () => {
  it("adds up options and join, and does not reach other accounts", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    try {
      for (let sent = 1; sent < INVITE_ACCOUNT_LIMIT.limit; sent += 1) {
        await options("nina")
      }
      expect((await join("nina", {})).status).toBe(400)
      expect(await options("nina")).toMatchObject({
        status: 429,
        body: { code: "rate_limited" },
      })
      expect((await join("nina", existing(igor.id))).status).toBe(429)
      expect((await options("rui")).status).toBe(200)
      expect((await app.send(null, "GET", `/invites/${token}`)).status).toBe(
        200
      )
    } finally {
      vi.useRealTimers()
    }
  })
})
