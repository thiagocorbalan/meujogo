import {
  attendanceResponseSchema,
  goalkeeperLimitReachedErrorSchema,
} from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ACCOUNT_GAMES, type AccountGames } from "../../kernel/account-games.js"
import { PLAYER_GAMES, type PlayerGames } from "../../kernel/player-games.js"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import {
  ANOTHER_SESSION,
  NOON,
  STARTS_AT,
  SessionsNight,
  TONIGHT,
  UNKNOWN_ID,
  idOf,
  type StoredPlayer,
} from "../../testing/sessions-night.js"

const DEADLINE = new Date("2026-12-29T22:45:00Z")
let night: SessionsNight
let store: InMemoryAttendance

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const schedule = (...args: Parameters<SessionsNight["schedule"]>) =>
  night.schedule(...args)
const turnInto = (...args: Parameters<SessionsNight["turnInto"]>) =>
  night.turnInto(...args)
const register = (...args: Parameters<SessionsNight["register"]>) =>
  night.register(...args)
const answered = (...args: Parameters<SessionsNight["answered"]>) =>
  night.answered(...args)
const send = (...args: Parameters<SessionsNight["send"]>) => night.send(...args)

function draw(name: string, playerIds: readonly string[], sessionId = TONIGHT) {
  const id = night.newId()
  store.tables.teams.push({
    id,
    sessionId,
    name: `Time ${name}`,
    colorName: name,
    colorHex: "#FFD400",
    position: store.tables.teams.length + 1,
  })
  for (const playerId of playerIds) {
    answered(playerId, "confirmed", { sessionId })
    store.tables.members.push({
      groupId: "racha",
      sessionId,
      playerId,
      teamId: id,
      leftAt: null,
    })
  }
  return id
}

const answer = (account: string, value: string, sessionId = TONIGHT) =>
  send(account, "PUT", "/attendance/me", { answer: value }, { sessionId })
const set = (playerId: string, status: string, account = "mila") =>
  send(account, "PUT", `/attendance/${playerId}`, { status })
const promote = (playerId: string, teamId: string, account = "mila") =>
  send(account, "POST", "/queue/promote", { playerId, teamId })
const list = async (account = "pedro") =>
  (await send(account, "GET", "/attendance")).body

function answerOf(playerId: string, sessionId = TONIGHT) {
  return (
    store.tables.answers.find(
      (row) => row.playerId === playerId && row.sessionId === sessionId
    )?.status ?? null
  )
}

function teamOf(playerId: string, sessionId = TONIGHT) {
  return (
    store.tables.members.find(
      (row) =>
        row.playerId === playerId &&
        row.sessionId === sessionId &&
        row.leftAt === null
    )?.teamId ?? null
  )
}

const registrationOf = (playerId: string) =>
  store.tables.players.find(({ id }) => id === playerId)?.registration

describe("roles (RN-033)", () => {
  it.each([
    [null, 401],
    ["stranger", 404],
    ["pedro", 403],
    ["mila", 200],
    ["ana", 200],
    ["olga", 200],
  ])("%s marks somebody else with %i", async (account, status) => {
    const guga = register("Guga")
    register("Pedro", { userId: "pedro" })

    const response = await send(account, "PUT", `/attendance/${guga}`, {
      status: "confirmed",
    })

    expect(response.status).toBe(status)
    expect(answerOf(guga)).toBe(status === 200 ? "confirmed" : null)
  })

  it.each([
    [null, 401],
    ["stranger", 404],
    ["pedro", 403],
    ["mila", 200],
    ["ana", 200],
  ])("%s promotes with %i", async (account, status) => {
    turnInto("drawn")
    const guga = register("Guga")
    answered(guga, "queued", { queuePosition: 1 })
    const team = draw("Amarelo", [])

    const response = await send(account, "POST", "/queue/promote", {
      playerId: guga,
      teamId: team,
    })

    expect(response.status).toBe(status)
    expect(teamOf(guga)).toBe(status === 200 ? team : null)
  })

  it.each([
    [null, 401],
    ["stranger", 404],
    ["pedro", 200],
    ["mila", 200],
  ])("%s reads and answers with %i", async (account, status) => {
    register("Me", { userId: account })

    expect((await send(account, "GET", "/attendance")).status).toBe(status)
    expect(
      (await send(account, "PUT", "/attendance/me", { answer: "going" })).status
    ).toBe(status)
  })

  it("a player changes neither the presence nor the injury of another one", async () => {
    const guga = register("Guga", { userId: "rui" })
    const pedro = register("Pedro", { userId: "pedro" })
    answered(guga, "confirmed")

    for (const status of ["declined", "injured", "queued", "confirmed"]) {
      expect((await set(guga, status, "pedro")).status).toBe(403)
      // Not even their own, through the route of the operators.
      expect((await set(pedro, status, "pedro")).status).toBe(403)
    }
    const { status } = await send("pedro", "PUT", "/attendance/me", {
      answer: "injured",
      playerId: guga,
      userId: "rui",
      id: guga,
      role: "admin",
      groupId: "other",
    })

    expect(status).toBe(200)
    expect([answerOf(guga), registrationOf(guga)]).toEqual([
      "confirmed",
      "active",
    ])
    expect([answerOf(pedro), registrationOf(pedro)]).toEqual([
      "injured",
      "injured",
    ])
  })

  it("a member without a player reads, and is refused to answer", async () => {
    register("Pedro", { userId: "pedro" })
    // The account has a player, but in another group.
    register("Visitor", { userId: "visitor", groupId: "other" })

    expect(await answer("visitor", "going")).toMatchObject({
      status: 403,
      body: { code: "forbidden" },
    })
    expect((await list("visitor")).me).toBeNull()
    expect(store.tables.answers).toEqual([])
  })
})

describe("group scope (RN-002)", () => {
  it.each([
    ["GET", "/attendance", undefined],
    ["PUT", "/attendance/me", { answer: "going" }],
    ["PUT", "/attendance/:playerId", { status: "confirmed" }],
    ["POST", "/queue/promote", "promotion"],
  ])(
    "%s %s answers the same 404 to a session of another group, unknown and malformed",
    async (method, path, kind) => {
      const ana = register("Ana", { userId: "ana" })
      const body =
        kind === "promotion" ? { playerId: ana, teamId: UNKNOWN_ID } : kind
      schedule(ANOTHER_SESSION, { groupId: "other" })
      const call = (sessionId: string) =>
        send("ana", method, path.replace(":playerId", ana), body, { sessionId })

      const ofAnotherGroup = await call(ANOTHER_SESSION)

      expect(ofAnotherGroup.status).toBe(404)
      expect(ofAnotherGroup.body.code).toBe("not_found")
      expect(await call(UNKNOWN_ID)).toEqual(ofAnotherGroup)
      expect(await call("1")).toEqual(ofAnotherGroup)
      expect(store.tables.answers).toEqual([])
    }
  )

  it("answers the same 404 to a player of another group, unknown and malformed", async () => {
    const alien = register("Alien", { groupId: "other" })

    const ofAnotherGroup = await set(alien, "injured")

    expect(ofAnotherGroup.status).toBe(404)
    expect(await set(UNKNOWN_ID, "injured")).toEqual(ofAnotherGroup)
    expect(await set("1", "injured")).toEqual(ofAnotherGroup)
    expect(registrationOf(alien)).toBe("active")
    expect(JSON.stringify(await list())).not.toContain("Alien")
  })

  it("answers the same 404 to a team of another session and to an unknown one", async () => {
    turnInto("drawn")
    schedule(ANOTHER_SESSION, { status: "drawn", groupId: "other" })
    const guga = register("Guga")
    answered(guga, "queued", { queuePosition: 1 })
    const alien = draw("Azul", [], ANOTHER_SESSION)

    const ofAnotherGroup = await promote(guga, alien)

    expect(ofAnotherGroup.status).toBe(404)
    expect(await promote(guga, UNKNOWN_ID)).toEqual(ofAnotherGroup)
    expect(await promote(UNKNOWN_ID, alien)).toEqual(ofAnotherGroup)
    expect(answerOf(guga)).toBe("queued")
  })

  it("looks at the role before the session", async () => {
    schedule(ANOTHER_SESSION, { groupId: "other" })

    for (const sessionId of [ANOTHER_SESSION, UNKNOWN_ID, "1"]) {
      const { status } = await send(
        "pedro",
        "PUT",
        `/attendance/${UNKNOWN_ID}`,
        { status: "confirmed" },
        { sessionId }
      )
      expect(status).toBe(403)
    }
  })
})

describe("what the response shows (RN-216)", () => {
  const FORBIDDEN_KEYS =
    /"(skill|pace|fieldPosition|attributesRatedAt|userId|email|avatarKey|groupId|registration|changedBy)"/

  it.each(["pedro", "mila", "ana"])(
    "%s never receives attributes nor accounts, in any route",
    async (account) => {
      turnInto("drawn")
      const mine = register("Me", { userId: account, avatarKey: "me.webp" })
      const guga = register("Guga", { userId: "guga-account" })
      const team = draw("Amarelo", [])
      const responses = [
        await send(account, "GET", "/attendance"),
        await answer(account, "going"),
      ]
      if (account !== "pedro") {
        responses.push(await set(guga, "confirmed", account))
        responses.push(await promote(mine, team, account))
      }

      for (const { status, body } of responses) {
        const text = JSON.stringify(body)
        expect(status).toBe(200)
        expect(attendanceResponseSchema.parse(body)).toEqual(body)
        expect(text).not.toMatch(FORBIDDEN_KEYS)
        expect(text).not.toContain("guga-account")
        expect(text).not.toContain("example.com")
      }
    }
  )

  it("lists the active, the injured and who answered, each in their place", async () => {
    register("Ativo", { nickname: "Tivo", avatarKey: "a.webp", elo: 1342 })
    register("Lesionado", { registration: "injured" })
    register("Inativo", { registration: "inactive" })
    const late = register("Saiu", { registration: "inactive" })
    const second = register("Segundo")
    const first = register("Primeiro", { userId: "pedro" })
    answered(late, "declined")
    answered(second, "queued", { queuePosition: 9 })
    answered(first, "queued", { queuePosition: 4 })

    const { players, serverNow } = await list()

    expect(
      players.map((player: Record<string, unknown>) => [
        player.name,
        player.status,
        player.queuePosition,
        player.isMe,
      ])
    ).toEqual([
      ["Ativo", null, null, false],
      ["Lesionado", "injured", null, false],
      ["Saiu", "declined", null, false],
      ["Segundo", "queued", 2, false],
      ["Primeiro", "queued", 1, true],
    ])
    expect(players[0]).toEqual({
      id: expect.any(String),
      name: "Ativo",
      nickname: "Tivo",
      avatarUrl: "https://api.test/uploads/a.webp",
      position: "outfield",
      type: "regular",
      elo: 1342,
      status: null,
      queuePosition: null,
      teamId: null,
      isMe: false,
    })
    expect(serverNow).toBe(NOON.toISOString())
  })
})

describe("bodies", () => {
  it.each([
    ["/attendance/me", undefined],
    ["/attendance/me", {}],
    ["/attendance/me", []],
    ["/attendance/me", { answer: "confirmed" }],
    ["/attendance/me", { answer: ["going"] }],
    ["/attendance/:id", { status: "going" }],
    ["/attendance/:id", { status: null }],
    ["/queue/promote", { playerId: "1", teamId: "2" }],
    ["/queue/promote", { playerId: UNKNOWN_ID }],
  ])("answers 400 to %s with %j and saves nothing", async (path, body) => {
    const mine = register("Mila", { userId: "mila" })

    const response = await send(
      "mila",
      path.startsWith("/queue") ? "POST" : "PUT",
      path.replace(":id", mine),
      body
    )

    expect(response.status).toBe(400)
    expect(response.body.code).toBe("validation_failed")
    expect(store.tables.answers).toEqual([])
  })
})

describe("counter (CALC-02)", () => {
  function confirm(amount: number, extra: Partial<StoredPlayer> = {}) {
    for (let index = 0; index < amount; index++) {
      answered(register(`P${String(index)}`, extra), "confirmed")
    }
  }

  it.each([
    [0, 0, 3, 6],
    [2, 0, 1, 4],
    [3, 1, 3, 3],
    [5, 1, 1, 1],
    [6, 2, 3, 0],
    [8, 2, 1, 0],
    [9, 3, null, 0],
    [11, 3, null, 0],
  ])(
    "with %i outfield players there are %i teams, %s missing for the next and %i for a draw",
    async (
      outfieldConfirmed,
      teamCount,
      missingForNextTeam,
      missingForDraw
    ) => {
      confirm(outfieldConfirmed)

      expect((await list()).counter).toMatchObject({
        outfieldConfirmed,
        teamCount,
        missingForNextTeam,
        missingForDraw,
      })
    }
  )

  it("leaves out the goalkeepers and everyone who is not confirmed (RN-034)", async () => {
    confirm(4)
    confirm(1, { position: "goalkeeper" })
    answered(register("Fila"), "queued", { queuePosition: 1 })
    answered(register("Lesão"), "injured")
    answered(register("Fora"), "declined")

    expect((await list()).counter).toEqual({
      outfieldConfirmed: 4,
      teamCount: 1,
      missingForNextTeam: 2,
      missingForDraw: 2,
      goalkeepersConfirmed: 1,
      goalkeeperLimit: 2,
    })
  })

  it.each([
    ["per_team", 3, 3, 1],
    ["none", null, 4, 0],
  ] as const)(
    "with %s, the limit is %s",
    async (goalkeeperMode, goalkeeperLimit, outfield, goalkeepers) => {
      turnInto("preparing", { goalkeeperMode })
      confirm(3)
      confirm(1, { position: "goalkeeper" })

      expect((await list()).counter).toMatchObject({
        goalkeeperLimit,
        outfieldConfirmed: outfield,
        goalkeepersConfirmed: goalkeepers,
      })
    }
  )
})

describe("answering for myself (UC-07)", () => {
  it("saves at once and answers the whole list", async () => {
    const pedro = register("Pedro", { userId: "pedro" })

    const { status, body } = await answer("pedro", "going")

    expect(status).toBe(200)
    expect(body.players).toMatchObject([{ id: pedro, status: "confirmed" }])
    expect(body.me).toEqual({
      playerId: pedro,
      answers: ["not_going", "injured"],
      answerDeadline: DEADLINE.toISOString(),
    })
    expect(store.tables.answers).toMatchObject([
      { playerId: pedro, status: "confirmed", changedBy: "pedro" },
    ])
  })

  it.each([
    [-1000, 200, ["going"]],
    [0, 200, ["going"]],
    [1000, 409, []],
  ])(
    "%i ms from the deadline, going after not going answers %i",
    async (offset, status, answers) => {
      const pedro = register("Pedro", { userId: "pedro" })
      answered(pedro, "declined")
      vi.setSystemTime(DEADLINE.getTime() + offset)

      expect((await list()).me.answers).toEqual(answers)
      const response = await answer("pedro", "going")

      expect(response.status).toBe(status)
      expect(answerOf(pedro)).toBe(status === 200 ? "confirmed" : "declined")
      if (status === 409) {
        expect(response.body).toEqual({
          code: "answer_deadline_passed",
          message: "Falta pouco para o jogo. Fale com quem organiza.",
        })
        expect((await set(pedro, "confirmed")).status).toBe(200)
        expect(answerOf(pedro)).toBe("confirmed")
      }
    }
  )

  it("ends with the first match, even before the deadline", async () => {
    const pedro = register("Pedro", { userId: "pedro" })
    answered(pedro, "declined")
    turnInto("in_progress")

    for (const value of ["going", "not_going", "injured", "recovered"]) {
      expect(await answer("pedro", value)).toEqual({
        status: 409,
        body: {
          code: "session_already_started",
          message: "O jogo já começou.",
        },
      })
    }
    expect((await list()).me.answers).toEqual([])
    expect((await set(pedro, "confirmed")).status).toBe(200)
    expect(answerOf(pedro)).toBe("queued")
  })

  it("an operator answers with the powers of an operator", async () => {
    const mila = register("Mila", { userId: "mila" })
    answered(mila, "declined")
    vi.setSystemTime(DEADLINE.getTime() + 1000)

    expect((await answer("mila", "going")).status).toBe(200)
    expect(answerOf(mila)).toBe("confirmed")
  })
})

describe("goalkeepers (RN-036)", () => {
  const goalkeeper = { position: "goalkeeper" } as const

  it("refuses over the limit, telling it, and does not hide the answer", async () => {
    const pedro = register("Pedro", { ...goalkeeper, userId: "pedro" })
    answered(register("Um", goalkeeper), "confirmed")
    answered(register("Dois", goalkeeper), "confirmed")

    expect((await list()).me.answers).toContain("going")
    for (const { status, body } of [
      await answer("pedro", "going"),
      await set(pedro, "confirmed"),
    ]) {
      expect(status).toBe(409)
      expect(goalkeeperLimitReachedErrorSchema.parse(body)).toEqual(body)
      expect(body).toEqual({
        code: "goalkeeper_limit_reached",
        message: "Máximo de 2 goleiros.",
        details: { limit: 2 },
      })
    }
    expect(answerOf(pedro)).toBeNull()
  })

  it("lets only one of two take the last place at the same time", async () => {
    register("Pedro", { ...goalkeeper, userId: "pedro" })
    register("Rui", { ...goalkeeper, userId: "rui" })
    answered(register("Um", goalkeeper), "confirmed")

    const responses = await Promise.all([
      answer("pedro", "going"),
      answer("rui", "going"),
    ])

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409])
    expect((await list()).counter.goalkeepersConfirmed).toBe(2)
  })

  it("who arrives late is available, and not in the queue", async () => {
    turnInto("in_progress")
    const late = register("Tarde", goalkeeper)

    await set(late, "confirmed")

    expect([answerOf(late), teamOf(late)]).toEqual(["confirmed", null])
  })
})

describe("the queue (RN-035)", () => {
  it("puts who confirms after the draw at its end, whatever the gaps", async () => {
    turnInto("drawn")
    register("Pedro", { userId: "pedro" })
    answered(register("Um"), "queued", { queuePosition: 7 })

    const { body } = await answer("pedro", "going")

    expect(
      body.players.map((player: { queuePosition: number }) => [
        player.queuePosition,
      ])
    ).toEqual([[2], [1]])
    expect(store.tables.answers.at(-1)).toMatchObject({ queuePosition: 8 })
  })

  it("gives different places to two at the same time", async () => {
    turnInto("drawn")
    register("Pedro", { userId: "pedro" })
    register("Rui", { userId: "rui" })

    const responses = await Promise.all([
      answer("pedro", "going"),
      answer("rui", "going"),
    ])

    expect(responses.map(({ status }) => status)).toEqual([200, 200])
    expect(
      store.tables.answers.map(({ queuePosition }) => queuePosition).sort()
    ).toEqual([1, 2])
  })

  it.each(["not_going", "injured"])(
    "suggests the first one for the spot of who leaves a team with %s, and puts nobody in",
    async (value) => {
      turnInto("drawn")
      const pedro = register("Pedro", { userId: "pedro" })
      const team = draw("Amarelo", [pedro, register("A"), register("B")])
      const second = register("Segundo")
      const first = register("Primeiro")
      answered(second, "queued", { queuePosition: 2 })
      answered(first, "queued", { queuePosition: 1 })
      expect((await list()).openSpots).toEqual([])

      const { body } = await answer("pedro", value)

      expect(body.openSpots).toEqual([
        {
          team: {
            id: team,
            name: "Time Amarelo",
            colorName: "Amarelo",
            colorHex: "#FFD400",
          },
          suggestedPlayerId: first,
        },
      ])
      expect(teamOf(pedro)).toBeNull()
      expect([answerOf(first), teamOf(first)]).toEqual(["queued", null])
    }
  )

  it("passes over a goalkeeper who is queued, in the suggestion and in the promotion", async () => {
    turnInto("drawn")
    const team = draw("Amarelo", [register("A"), register("B")])
    const goalkeeper = register("Goleiro", { position: "goalkeeper" })
    const outfield = register("Linha")
    answered(goalkeeper, "queued", { queuePosition: 1 })
    answered(outfield, "queued", { queuePosition: 2 })

    expect((await list()).openSpots).toMatchObject([
      { suggestedPlayerId: outfield },
    ])
    expect(await promote(goalkeeper, team)).toMatchObject({
      status: 409,
      body: { code: "invalid_transition" },
    })
    expect([answerOf(goalkeeper), teamOf(goalkeeper)]).toEqual(["queued", null])
  })

  it.each([
    ["preparing", 0],
    ["drawn", 1],
    ["in_progress", 1],
    ["closed", 0],
    ["canceled", 0],
    ["voided", 0],
  ] as const)(
    "in a %s session, a team short of players is %i open spot",
    async (status, amount) => {
      turnInto(status)
      draw("Amarelo", [register("A")])

      expect((await list()).openSpots).toHaveLength(amount)
    }
  )

  it("a team of 5 against one of 4 has no spot (RN-095)", async () => {
    turnInto("drawn", { leftoverPolicy: "distribute" })
    draw(
      "Amarelo",
      ["a", "b", "c", "d"].map((name) => register(name))
    )
    draw(
      "Azul",
      ["e", "f", "g"].map((name) => register(name))
    )

    expect((await list()).openSpots).toEqual([])
  })

  it("promotes into the spot, and once only for two at the same time", async () => {
    turnInto("drawn")
    const team = draw("Amarelo", [register("A"), register("B")])
    const first = register("Primeiro")
    const second = register("Segundo")
    answered(first, "queued", { queuePosition: 1 })
    answered(second, "queued", { queuePosition: 2 })

    const responses = await Promise.all([
      promote(first, team),
      promote(second, team),
    ])

    expect(responses.map(({ status }) => status)).toEqual([200, 409])
    expect(responses[1]?.body).toEqual({
      code: "no_open_spot",
      message: "Esse time já está completo.",
    })
    expect([answerOf(first), teamOf(first)]).toEqual(["confirmed", team])
    expect([answerOf(second), teamOf(second)]).toEqual(["queued", null])
  })

  it("promotes only who is queued", async () => {
    turnInto("drawn")
    const team = draw("Amarelo", [])
    const guga = register("Guga")

    expect(await promote(guga, team)).toMatchObject({
      status: 409,
      body: { code: "invalid_transition" },
    })
    expect(teamOf(guga)).toBeNull()
  })

  it("keeps who is in a team when the game is in progress", async () => {
    turnInto("in_progress")
    const guga = register("Guga")
    const team = draw("Amarelo", [guga])

    for (const status of ["declined", "injured", "queued"]) {
      expect((await set(guga, status)).status).toBe(409)
    }
    expect([answerOf(guga), teamOf(guga)]).toEqual(["confirmed", team])
  })
})

describe("injury (RN-034)", () => {
  it("changes the player and the history with the answer, and releases them with it", async () => {
    const pedro = register("Pedro", { userId: "pedro" })
    answered(pedro, "confirmed")

    await answer("pedro", "injured")

    expect(registrationOf(pedro)).toBe("injured")
    expect(store.tables.injuries).toEqual([
      {
        groupId: "racha",
        playerId: pedro,
        sessionId: TONIGHT,
        injuredAt: NOON,
        releasedAt: null,
      },
    ])
    expect((await list()).counter.outfieldConfirmed).toBe(0)
    expect((await list()).me.answers).toEqual(["recovered"])

    const later = new Date(NOON.getTime() + 60_000)
    vi.setSystemTime(later)
    await answer("pedro", "recovered")

    expect([answerOf(pedro), registrationOf(pedro)]).toEqual([
      "confirmed",
      "active",
    ])
    expect(store.tables.injuries).toMatchObject([{ releasedAt: later }])
  })

  it.each(["pedro", "mila"])(
    "offers only the recovery to %s, who shows as injured",
    async (account) => {
      register("Me", { userId: account, registration: "injured" })

      expect((await list(account)).me.answers).toEqual(["recovered"])
    }
  )

  it.each(["saveStatus", "openInjury"] as const)(
    "saves nothing when %s fails",
    async (step) => {
      const pedro = register("Pedro", { userId: "pedro" })
      answered(pedro, "confirmed")
      store.failOn = step

      expect((await answer("pedro", "injured")).status).toBe(500)

      expect([answerOf(pedro), registrationOf(pedro)]).toEqual([
        "confirmed",
        "active",
      ])
    }
  )

  it("releases who was injured without a date, and goes to the queue once drawn", async () => {
    turnInto("drawn")
    const pedro = register("Pedro", {
      userId: "pedro",
      registration: "injured",
    })

    expect((await answer("pedro", "recovered")).status).toBe(200)

    expect([answerOf(pedro), registrationOf(pedro)]).toEqual([
      "queued",
      "active",
    ])
    expect(store.tables.injuries).toEqual([])
  })

  it("reaches the other sessions that did not start, each by its own state", async () => {
    schedule(ANOTHER_SESSION, { status: "drawn" })
    const pedro = register("Pedro", { userId: "pedro" })
    draw("Amarelo", [pedro], ANOTHER_SESSION)

    await answer("pedro", "injured")

    expect(answerOf(pedro, ANOTHER_SESSION)).toBe("injured")
    expect(teamOf(pedro, ANOTHER_SESSION)).toBeNull()

    await answer("pedro", "recovered")

    expect(answerOf(pedro)).toBe("confirmed")
    expect(answerOf(pedro, ANOTHER_SESSION)).toBe("queued")
  })

  it("does not reach a session that already started", async () => {
    const closed = idOf(3)
    schedule(closed, { status: "closed" })
    schedule(ANOTHER_SESSION, { status: "in_progress" })
    const pedro = register("Pedro", { userId: "pedro" })
    answered(pedro, "confirmed", { sessionId: closed })
    answered(pedro, "queued", { sessionId: ANOTHER_SESSION, queuePosition: 1 })

    await answer("pedro", "injured")

    expect(answerOf(pedro, closed)).toBe("confirmed")
    expect(answerOf(pedro, ANOTHER_SESSION)).toBe("queued")
  })

  it("is not a way around the deadline through another session", async () => {
    schedule(ANOTHER_SESSION)
    const pedro = register("Pedro", { userId: "pedro" })
    answered(pedro, "declined")
    vi.setSystemTime(DEADLINE.getTime() + 1000)

    expect((await answer("pedro", "injured")).status).toBe(409)
    expect((await answer("pedro", "injured", ANOTHER_SESSION)).status).toBe(200)
    expect(answerOf(pedro)).toBe("declined")
    expect((await answer("pedro", "going")).status).toBe(409)
    expect((await list()).me.answers).toEqual(["recovered"])

    // From this session, the recovery is of the player and not of the answer.
    expect((await answer("pedro", "recovered")).status).toBe(200)
    expect([answerOf(pedro), registrationOf(pedro)]).toEqual([
      "declined",
      "active",
    ])
    expect(answerOf(pedro, ANOTHER_SESSION)).toBe("confirmed")
    expect((await answer("pedro", "going")).status).toBe(409)

    await answer("pedro", "injured", ANOTHER_SESSION)
    await answer("pedro", "recovered", ANOTHER_SESSION)
    expect(answerOf(pedro)).toBe("declined")
  })

  it("gives no answer to a goalkeeper whose place was taken elsewhere", async () => {
    schedule(ANOTHER_SESSION)
    const goalkeeper = { position: "goalkeeper" } as const
    const pedro = register("Pedro", {
      ...goalkeeper,
      userId: "pedro",
      registration: "injured",
    })
    answered(pedro, "injured")
    answered(pedro, "injured", { sessionId: ANOTHER_SESSION })
    for (const name of ["Um", "Dois"]) {
      answered(register(name, goalkeeper), "confirmed", {
        sessionId: ANOTHER_SESSION,
      })
    }

    expect(await answer("pedro", "recovered", ANOTHER_SESSION)).toMatchObject({
      status: 409,
      body: { code: "goalkeeper_limit_reached" },
    })
    expect(registrationOf(pedro)).toBe("injured")

    expect((await answer("pedro", "recovered")).status).toBe(200)
    expect(answerOf(pedro)).toBe("confirmed")
    expect(answerOf(pedro, ANOTHER_SESSION)).toBeNull()
  })
})

describe("PlayerGames: what changes in the registration (RN-034)", () => {
  const change = (
    playerId: string,
    status: "active" | "inactive",
    groupId = "racha"
  ) =>
    night.app
      .get<PlayerGames>(PLAYER_GAMES, { strict: false })
      .statusChanged({ groupId, playerId, status, changedBy: "ana" })

  it("reactivating brings the player back, and does not fail with the goal full", async () => {
    schedule(ANOTHER_SESSION, { status: "drawn" })
    const goalkeeper = { position: "goalkeeper" } as const
    const guga = register("Guga", { ...goalkeeper, registration: "injured" })
    answered(guga, "injured")
    answered(guga, "injured", { sessionId: ANOTHER_SESSION })
    answered(register("Um", goalkeeper), "confirmed")
    answered(register("Dois", goalkeeper), "confirmed")

    await change(guga, "active")

    expect(answerOf(guga)).toBeNull()
    expect(answerOf(guga, ANOTHER_SESSION)).toBe("confirmed")
  })

  it("inactivating erases the answers instead of refusing for the person", async () => {
    schedule(ANOTHER_SESSION, { status: "drawn" })
    const started = idOf(3)
    schedule(started, { status: "in_progress" })
    const guga = register("Guga")
    answered(guga, "declined")
    draw("Amarelo", [guga], ANOTHER_SESSION)
    const team = draw("Azul", [guga], started)

    await change(guga, "inactive")

    expect([answerOf(guga), answerOf(guga, ANOTHER_SESSION)]).toEqual([
      null,
      null,
    ])
    expect(teamOf(guga, ANOTHER_SESSION)).toBeNull()
    expect([answerOf(guga, started), teamOf(guga, started)]).toEqual([
      "confirmed",
      team,
    ])
  })

  it("leaves alone a player of another group", async () => {
    const guga = register("Guga")
    answered(guga, "confirmed")

    await change(guga, "inactive", "other")

    expect(answerOf(guga)).toBe("confirmed")
  })
})

describe("PlayerGames: who becomes a goalkeeper (RN-036)", () => {
  const goalkeeper = { position: "goalkeeper" } as const
  const REFUSED = { code: "goalkeeper_limit_in_game" }

  const positionOf = (playerId: string) =>
    store.tables.players.find(({ id }) => id === playerId)?.position

  /** What the edit of the player does, in its transaction. */
  const becomeGoalkeeper = (playerId: string, groupId = "racha") =>
    store.run(async () => {
      await night.app
        .get<PlayerGames>(PLAYER_GAMES, { strict: false })
        .moveToGoal({ groupId, playerId, changedBy: "olga" })
      store.tables.players = store.tables.players.map((player) =>
        player.id === playerId && player.groupId === groupId
          ? { ...player, ...goalkeeper }
          : player
      )
    })

  function confirmed(
    name: string,
    extra: Partial<StoredPlayer> = {},
    sessionId = TONIGHT
  ) {
    const id = register(name, extra)
    answered(id, "confirmed", { sessionId })
    return id
  }

  function queued(
    name: string,
    queuePosition: number,
    extra: Partial<StoredPlayer> = {}
  ) {
    const id = register(name, extra)
    answered(id, "queued", { queuePosition })
    return id
  }

  const fillGoal = (sessionId = TONIGHT) =>
    ["Um", "Dois"].map((name) => confirmed(name, goalkeeper, sessionId))

  it.each(["preparing", "drawn", "in_progress"] as const)(
    "is refused in a %s game with the goal full",
    async (status) => {
      turnInto(status)
      fillGoal()
      const guga = confirmed("Guga")

      await expect(becomeGoalkeeper(guga)).rejects.toMatchObject({
        ...REFUSED,
        details: { limit: 2, startsAt: STARTS_AT.toISOString() },
      })
      expect(positionOf(guga)).toBe("outfield")
      expect(store.published).toEqual([])
    }
  )

  it.each(["preparing", "drawn", "in_progress"] as const)(
    "is refused to who is in the queue of a %s game with the goal full",
    async (status) => {
      turnInto(status)
      fillGoal()
      const guga = queued("Guga", 1)

      await expect(becomeGoalkeeper(guga)).rejects.toMatchObject({
        ...REFUSED,
        details: { limit: 2, startsAt: STARTS_AT.toISOString() },
      })
      expect(positionOf(guga)).toBe("outfield")
    }
  )

  type Queued = { id: string; queuePosition: number }
  const queue = async () =>
    (await list()).players
      .filter(({ status }: { status: string }) => status === "queued")
      .toSorted(
        (one: Queued, other: Queued) => one.queuePosition - other.queuePosition
      )
      .map(({ id, queuePosition }: Queued) => [id, queuePosition])

  it("takes who was in the queue to the goal of every open game, and keeps the order of the others", async () => {
    turnInto("drawn")
    schedule(ANOTHER_SESSION, { status: "in_progress" })
    const [first, guga, last] = ["Rui", "Guga", "Pedro"].map((name, index) =>
      queued(name, index + 1)
    ) as [string, string, string]
    answered(guga, "queued", { sessionId: ANOTHER_SESSION, queuePosition: 1 })

    await becomeGoalkeeper(guga)

    const saved = { status: "confirmed", queuePosition: null }
    expect(
      store.tables.answers.filter(({ playerId }) => playerId === guga)
    ).toMatchObject([
      { ...saved, sessionId: TONIGHT, changedBy: "olga" },
      { ...saved, sessionId: ANOTHER_SESSION, changedBy: "olga" },
    ])
    expect([teamOf(guga), teamOf(guga, ANOTHER_SESSION)]).toEqual([null, null])
    expect(await queue()).toEqual([
      [first, 1],
      [last, 2],
    ])
  })

  it("moves nobody when the goal of one of the games is full", async () => {
    turnInto("drawn")
    schedule(ANOTHER_SESSION, { status: "drawn" })
    const guga = queued("Guga", 1)
    answered(guga, "queued", { sessionId: ANOTHER_SESSION, queuePosition: 1 })
    fillGoal(ANOTHER_SESSION)

    await expect(becomeGoalkeeper(guga)).rejects.toMatchObject(REFUSED)

    expect([answerOf(guga), answerOf(guga, ANOTHER_SESSION)]).toEqual([
      "queued",
      "queued",
    ])
    expect(positionOf(guga)).toBe("outfield")
  })

  it("keeps the place in the queue without a goalkeeper strategy", async () => {
    turnInto("drawn", { goalkeeperMode: "none" })
    const guga = queued("Guga", 1)
    const pedro = queued("Pedro", 2)

    await becomeGoalkeeper(guga)

    expect(await queue()).toEqual([
      [guga, 1],
      [pedro, 2],
    ])
  })

  it("leaves no room for another goalkeeper, even after the attendance reopens", async () => {
    turnInto("drawn")
    confirmed("Um", goalkeeper)
    const late = register("Atrasado", goalkeeper)
    await becomeGoalkeeper(queued("Guga", 1))
    const refusal = {
      status: 409,
      body: { code: "goalkeeper_limit_reached" },
    }

    expect(await set(late, "confirmed")).toMatchObject(refusal)
    expect((await send("mila", "POST", "/reopen")).status).toBe(200)
    expect(await set(late, "confirmed")).toMatchObject(refusal)

    expect((await list()).counter.goalkeepersConfirmed).toBe(2)
  })

  it("stays confirmed without a team as an outfield player again, until the operator uses the queue", async () => {
    turnInto("drawn")
    const guga = queued("Guga", 1)
    const pedro = queued("Pedro", 2)
    await becomeGoalkeeper(guga)

    store.tables.players = store.tables.players.map((player) =>
      player.id === guga ? { ...player, position: "outfield" } : player
    )

    expect([answerOf(guga), teamOf(guga)]).toEqual(["confirmed", null])
    expect(await queue()).toEqual([[pedro, 1]])
    expect((await set(guga, "queued")).status).toBe(200)
    expect(await queue()).toEqual([
      [pedro, 1],
      [guga, 2],
    ])
  })

  it("counts who is in the queue for a confirmed player too", async () => {
    turnInto("drawn")
    confirmed("Um", goalkeeper)
    queued("Guga", 1, goalkeeper)

    await expect(becomeGoalkeeper(confirmed("Pedro"))).rejects.toMatchObject(
      REFUSED
    )
  })

  it.each(["one after the other", "at the same time"])(
    "keeps the limit when the attendance reopens after edits of the queue %s",
    async (order) => {
      turnInto("drawn")
      confirmed("Um", goalkeeper)
      const queue = ["Guga", "Pedro", "Rui"].map((name, index) =>
        queued(name, index + 1)
      )
      const edit = (id: string) =>
        becomeGoalkeeper(id).then(
          () => true,
          () => false
        )

      const accepted: boolean[] = []
      if (order === "at the same time") {
        accepted.push(...(await Promise.all(queue.map(edit))))
      } else {
        for (const id of queue) accepted.push(await edit(id))
      }
      const { status } = await send("mila", "POST", "/reopen")

      expect(accepted.filter(Boolean)).toHaveLength(1)
      expect(status).toBe(200)
      expect(queue.map((id) => answerOf(id))).toEqual(
        queue.map(() => "confirmed")
      )
      expect((await list()).counter.goalkeepersConfirmed).toBe(2)
    }
  )

  it.each(["closed", "canceled", "voided"] as const)(
    "does not mind a %s game",
    async (status) => {
      turnInto(status)
      fillGoal()
      const guga = confirmed("Guga")

      await becomeGoalkeeper(guga)

      expect(positionOf(guga)).toBe("goalkeeper")
    }
  )

  it("looks at every open game, and not only at the first", async () => {
    schedule(ANOTHER_SESSION, { status: "in_progress" })
    const guga = confirmed("Guga")
    answered(guga, "confirmed", { sessionId: ANOTHER_SESSION })
    fillGoal(ANOTHER_SESSION)

    await expect(becomeGoalkeeper(guga)).rejects.toMatchObject(REFUSED)
  })

  it("follows the settings copied to the game", async () => {
    turnInto("preparing", { goalkeeperMode: "per_team", maxTeams: 3 })
    fillGoal()

    await becomeGoalkeeper(confirmed("Guga"))
    await expect(becomeGoalkeeper(confirmed("Pedro"))).rejects.toMatchObject({
      ...REFUSED,
      details: { limit: 3 },
    })

    turnInto("preparing", { goalkeeperMode: "none" })
    await becomeGoalkeeper(confirmed("Rui"))
  })

  it("lets who has no place in the game change", async () => {
    fillGoal()
    const silent = register("Guga")
    const gone = register("Pedro")
    answered(gone, "declined")

    await becomeGoalkeeper(silent)
    await becomeGoalkeeper(gone)

    expect([silent, gone].map(positionOf)).toEqual(["goalkeeper", "goalkeeper"])
  })

  it("lets who already is a goalkeeper stay in a game over the limit", async () => {
    const [one = ""] = fillGoal()
    confirmed("Três", goalkeeper)

    await expect(becomeGoalkeeper(one)).resolves.toBeUndefined()
  })

  it("leaves a player of another group to who writes it", async () => {
    fillGoal()
    const guga = confirmed("Guga")

    await expect(becomeGoalkeeper(guga, "other")).resolves.toBeUndefined()
    expect(positionOf(guga)).toBe("outfield")
  })

  it("lets only one of two edits at the same time take the last place", async () => {
    confirmed("Um", goalkeeper)
    const both = [confirmed("Guga"), confirmed("Pedro")]

    const results = await Promise.allSettled(
      both.map((id) => becomeGoalkeeper(id))
    )

    expect(results.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(both.map(positionOf).toSorted()).toEqual(["goalkeeper", "outfield"])
  })

  it.each(["edit first", "confirmation first"])(
    "lets only one of an edit and a confirmation take the last place, %s",
    async (order) => {
      confirmed("Um", goalkeeper)
      const guga = confirmed("Guga")
      const late = register("Atrasado", goalkeeper)
      const edit = () =>
        becomeGoalkeeper(guga).then(
          () => true,
          () => false
        )
      const confirmation = async () =>
        (await set(late, "confirmed")).status === 200
      const both =
        order === "edit first" ? [edit, confirmation] : [confirmation, edit]

      const accepted = await Promise.all(both.map((take) => take()))

      expect(accepted.filter(Boolean)).toHaveLength(1)
      const { counter } = await list()
      expect(counter.goalkeepersConfirmed).toBe(2)
    }
  )
})

describe("AccountGames: a deleted account (RN-239)", () => {
  it("leaves no answer in what has not started, in any group, and touches nobody else", async () => {
    turnInto("drawn")
    const closed = idOf(3)
    schedule(closed, { status: "closed" })
    schedule(ANOTHER_SESSION, { groupId: "other" })
    const pedro = register("Pedro", { userId: "pedro" })
    const other = register("Pedro B", { userId: "pedro", groupId: "other" })
    const rui = register("Rui", { userId: "rui" })
    const team = draw("Amarelo", [pedro, rui, register("C")])
    answered(pedro, "confirmed", { sessionId: closed })
    store.tables.answers.push({
      groupId: "other",
      sessionId: ANOTHER_SESSION,
      playerId: other,
      status: "declined",
      queuePosition: null,
      changedBy: "pedro",
    })

    const games = night.app.get<AccountGames>(ACCOUNT_GAMES, { strict: false })
    await store.run(() => games.cancelAttendance("pedro"))

    expect([answerOf(pedro), teamOf(pedro)]).toEqual([null, null])
    expect(answerOf(other, ANOTHER_SESSION)).toBeNull()
    expect(answerOf(pedro, closed)).toBe("confirmed")
    expect([answerOf(rui), teamOf(rui)]).toEqual(["confirmed", team])
    expect((await list("rui")).openSpots).toMatchObject([
      { team: { id: team } },
    ])
  })
})

describe("AccountGames: an account in a game in progress", () => {
  const isPlaying = (userId = "pedro") => {
    const games = night.app.get<AccountGames>(ACCOUNT_GAMES, { strict: false })
    return store.run(() => games.isPlaying(userId))
  }

  it.each([
    ["in_progress", "confirmed", true],
    ["in_progress", "queued", true],
    ["in_progress", "declined", false],
    ["in_progress", "injured", false],
    ["drawn", "confirmed", false],
    ["closed", "confirmed", false],
  ] as const)("%s, %s: %s", async (status, answer, expected) => {
    const another = register("Pedro", { userId: "pedro", groupId: "other" })
    schedule(ANOTHER_SESSION, { groupId: "other", status })
    answered(another, answer, { sessionId: ANOTHER_SESSION })
    answered(register("Rui", { userId: "rui" }), "confirmed")

    expect(await isPlaying()).toBe(expected)
    expect(await isPlaying("rui")).toBe(false)
  })

  it("sees the session that starts while its turn is awaited", async () => {
    turnInto("drawn")
    const pedro = register("Pedro", { userId: "pedro" })
    answered(pedro, "confirmed")

    const starting = store.run(async () => {
      await store.lock({ groupId: "racha", sessionId: TONIGHT })
      await Promise.resolve()
      await store.startSession({ groupId: "racha", sessionId: TONIGHT })
    })
    const [, found] = await Promise.all([starting, isPlaying()])

    expect(found).toBe(true)
    expect(answerOf(pedro)).toBe("confirmed")
  })
})

describe("the limit of answers of an account", () => {
  const LIMITED = { status: 429, body: { code: "rate_limited" } }

  it("is 30 a minute, adding up the sessions", async () => {
    night.schedule(ANOTHER_SESSION)
    const pedro = night.register("Pedro", { userId: "pedro" })
    night.register("Rui", { userId: "rui" })
    for (let sent = 0; sent < 30; sent++) {
      const { status } = await answer(
        "pedro",
        sent % 2 === 0 ? "going" : "not_going",
        sent % 3 === 0 ? ANOTHER_SESSION : TONIGHT
      )
      expect(status).toBe(200)
    }

    expect(await answer("pedro", "going")).toMatchObject(LIMITED)
    expect((await answer("rui", "going")).status).toBe(200)
    expect((await send("pedro", "GET", "/attendance")).status).toBe(200)
    expect((await set(pedro, "confirmed")).status).toBe(200)
  })

  it("does not reach what the operator answers for the others", async () => {
    const mila = night.register("Mila", { userId: "mila" })
    for (let sent = 0; sent < 30; sent++) await answer("mila", "going")

    expect(await answer("mila", "going")).toMatchObject(LIMITED)
    expect((await set(mila, "declined")).status).toBe(200)
  })
})
