import { matchSchema } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  RunningMatch,
  at,
  eventIdOf,
  type Where,
} from "../../testing/running-match.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  UNKNOWN_ID,
} from "../../testing/sessions-night.js"

const [CHANGE, SECOND, PAUSE] = [eventIdOf(1), eventIdOf(2), eventIdOf(3)]
const NOT_AVAILABLE = {
  status: 409,
  body: {
    code: "player_not_available",
    message: "Essa pessoa não pode entrar agora.",
  },
}
const SECOND_GOALKEEPER = {
  status: 409,
  body: {
    code: "second_goalkeeper",
    message: "Esse time já tem goleiro. Use Trocar goleiro.",
  },
}

let night: SessionsNight
let match: RunningMatch
/** On the field, in the queue, of the team that waits, and without an answer. */
let ana: string
let queued: string
let waiting: string
let outsider: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  match = await RunningMatch.start(night)
  ana = match.player(0, 0)
  queued = String(night.queue()[0])
  waiting = match.player(2, 0)
  outsider = night.register("Outsider")
  vi.setSystemTime(at(60))
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const teamOf = (index: number) => night.membersOf(String(match.teamIds[index]))
const staysOf = (id: string) =>
  night.store.tables.participations
    .filter(({ playerId }) => playerId === id)
    .map(({ enteredAtS, leftAtS }) => [enteredAtS, leftAtS])

/** What does not belong to the match. */
const squad = () => {
  const { members, answers, players, injuries, setups } = night.store.tables
  return structuredClone({
    ...{ answers, players, injuries, setups },
    members: members.filter(({ leftAt }) => leftAt === null),
  })
}

describe("a change only for the match (RN-080)", () => {
  it.each([
    ["the queue", () => queued],
    ["the team that waits", () => waiting],
  ])(
    "from %s changes who plays, and nothing after the match",
    async (_from, entering) => {
      const before = squad()

      const { status, body } = await match.substitute(ana, entering(), CHANGE, {
        ...{ type: "temporary", reason: "fatigue" },
      })

      expect(status).toBe(200)
      expect(match.onField(0)).toContain(entering())
      expect(match.onField(0)).not.toContain(ana)
      expect(staysOf(ana)).toEqual([[0, 60]])
      expect(staysOf(entering())).toEqual([[60, null]])
      expect(body.events).toEqual([
        {
          ...{ id: CHANGE, type: "substitution", minuteS: 60 },
          ...{ teamId: match.teamIds[0], playerId: ana },
          ...{ relatedPlayerId: entering(), reason: "fatigue" },
          ...{ isTemporary: true, recordedByMe: true },
        },
      ])
      await match.finish()
      expect(squad()).toEqual(before)
    }
  )

  it("puts at the end of the queue who had not answered", async () => {
    await match.substitute(ana, outsider, CHANGE, { type: "temporary" })

    expect(match.onField(0)).toContain(outsider)
    expect(night.queue()).toEqual([queued, outsider])
    expect(teamOf(0)).toContain(ana)
  })

  it("lets who came in leave only for the match or hurt", async () => {
    await match.substitute(ana, queued, CHANGE, { type: "temporary" })

    await expect(
      match.substitute(queued, waiting, SECOND)
    ).resolves.toMatchObject({
      status: 400,
      body: {
        details: {
          fields: {
            type: [
              "Quem entrou só nesta partida só pode ser trocado nesta partida.",
            ],
          },
        },
      },
    })
    const again = { type: "temporary" }
    expect(
      (await match.substitute(queued, waiting, SECOND, again)).status
    ).toBe(200)
    expect(match.onField(0)).toContain(waiting)
  })
})

describe("a change for good (RN-080)", () => {
  it.each([
    ["the queue", () => queued],
    ["the group", () => outsider],
  ])(
    "from %s gives the place in the team, and sends who leaves to the end of the queue",
    async (_from, entering) => {
      const [last] = night.enqueue(["Last"])

      expect((await match.substitute(ana, entering(), CHANGE)).status).toBe(200)

      expect(teamOf(0)).toContain(entering())
      expect(teamOf(0)).not.toContain(ana)
      expect(night.answerOf(entering())).toBe("confirmed")
      const others = [queued, last].filter((id) => id !== entering())
      expect(night.queue()).toEqual([...others, ana])
    }
  )

  it("with the team that waits, one takes the place of the other", async () => {
    await match.substitute(ana, waiting, CHANGE)

    expect(teamOf(0)).toContain(waiting)
    expect(teamOf(2)).toContain(ana)
    expect(night.queue()).toEqual([queued])
  })
})

describe("an injury on the field (RN-081)", () => {
  const hurt = (entering?: string, id = CHANGE, leaving = ana) =>
    match.substitute(leaving, entering, id, { reason: "injury" })

  it("opens the injury with the session, and who comes in keeps the place", async () => {
    const { body } = await hurt(queued)

    expect(body.events).toMatchObject([
      { type: "injury", playerId: ana, relatedPlayerId: queued },
    ])
    expect(night.answerOf(ana)).toBe("injured")
    expect(night.registrationOf(ana)).toBe("injured")
    expect(night.store.tables.injuries).toMatchObject([
      { playerId: ana, injuredAt: at(60), releasedAt: null },
    ])
    expect(teamOf(0)).toContain(queued)
    expect(teamOf(0)).not.toContain(ana)
    expect(night.queue()).toEqual([])
  })

  it("leaves an open place in the team that gave somebody, or in the one that lost them", async () => {
    await hurt(waiting)
    expect([teamOf(0).length, teamOf(2).length]).toEqual([3, 2])

    const { status } = await hurt(undefined, SECOND, match.player(1, 0))
    expect(status).toBe(200)
    expect([teamOf(1).length, match.onField(1).length]).toEqual([2, 3])
  })

  it("reaches the games that have not started, and only them", async () => {
    const CLOSED = night.newId()
    night.schedule(ANOTHER_SESSION)
    night.schedule(CLOSED, { status: "closed" })
    for (const sessionId of [ANOTHER_SESSION, CLOSED]) {
      night.answered(ana, "confirmed", { sessionId })
    }

    await hurt(queued)

    expect(night.answerOf(ana, ANOTHER_SESSION)).toBe("injured")
    expect(night.answerOf(ana, CLOSED)).toBe("confirmed")
  })

  it("of a guest does not touch the team", async () => {
    await match.substitute(ana, queued, CHANGE, { type: "temporary" })
    const team = teamOf(0)

    await hurt(waiting, SECOND, queued)

    expect(teamOf(0)).toEqual(team)
    expect(teamOf(2)).toContain(waiting)
    expect(night.answerOf(queued)).toBe("injured")
    expect(night.queue()).toEqual([])
  })

  it("of who is not on the field is not a change of the match", async () => {
    await expect(hurt(undefined, CHANGE, queued)).resolves.toMatchObject({
      status: 409,
      body: { code: "player_not_on_field" },
    })
  })
})

describe("who cannot come in", () => {
  it.each([
    ["is on the field", () => match.player(1, 0)],
    [
      "is hurt",
      () => {
        const id = night.register("Hurt", { registration: "injured" })
        return id
      },
    ],
    [
      "left the group",
      () => night.register("Gone", { registration: "inactive" }),
    ],
    [
      "is not going",
      () => {
        const id = night.register("Absent")
        night.answered(id, "declined")
        return id
      },
    ],
    [
      "is of another group",
      () => night.register("Other", { groupId: "other" }),
    ],
    ["does not exist", () => UNKNOWN_ID],
  ])("one who %s", async (_what, entering) => {
    const id = entering()
    const before = structuredClone(night.store.tables)
    await expect(match.substitute(ana, id, CHANGE)).resolves.toEqual(
      NOT_AVAILABLE
    )
    expect(night.store.tables).toEqual(before)
  })

  it("one who left this match for good, being of a team that plays", async () => {
    await match.substitute(ana, queued, CHANGE, { type: "temporary" })
    const back = { type: "temporary" }
    await expect(match.substitute(queued, ana, SECOND, back)).resolves.toEqual(
      NOT_AVAILABLE
    )
  })

  it("a second goalkeeper, or somebody for the goal", async () => {
    const third = night.register("Keeper 2", { position: "goalkeeper" })
    night.answered(third, "confirmed")
    await expect(match.substitute(ana, third, CHANGE)).resolves.toEqual(
      SECOND_GOALKEEPER
    )
    const keeper = String(match.keepers[0])
    await expect(match.substitute(keeper, queued, CHANGE)).resolves.toEqual(
      SECOND_GOALKEEPER
    )
  })
})

describe("the request", () => {
  it("repeated moves nobody again", async () => {
    const first = await match.substitute(ana, queued, CHANGE)
    const before = structuredClone(night.store.tables)

    expect(await match.substitute(ana, queued, CHANGE)).toEqual(first)

    expect(night.store.tables).toEqual(before)
  })

  it("answers the match with everyone who passed by it, and nothing private", async () => {
    const { body } = await match.substitute(ana, queued, CHANGE)

    expect(matchSchema.parse(body)).toEqual(body)
    expect(body.participations).toHaveLength(9)
    expect(body.participations).toContainEqual({
      ...{ playerId: ana, teamId: match.teamIds[0], role: "outfield" },
      ...{ enteredAtS: 0, leftAtS: 60 },
    })
    const people = body.people.map(({ id }: { id: string }) => id)
    expect(people).toHaveLength(9)
    expect(people).toEqual(expect.arrayContaining([ana, queued]))
    const shown = body.teams.a.players.map(({ id }: { id: string }) => id)
    expect(shown).toHaveLength(4)
    expect(shown).not.toContain(ana)
    expect(JSON.stringify(body)).not.toMatch(
      /"(skill|pace|email|registration|answer|places|squad|recordedBy)"/
    )
  })

  it("is refused in a match that ended, or that has too many events", async () => {
    const { events } = night.store.tables
    await match.score(ana, SECOND)
    const [goal] = night.store.tables.events
    if (!goal) throw new Error("No goal")
    for (let index = 0; index < 299; index++) {
      const clientEventId = night.newId()
      night.store.tables.events.push({
        ...goal,
        event: { ...goal.event, clientEventId },
      })
    }
    await expect(match.substitute(ana, queued, CHANGE)).resolves.toMatchObject({
      status: 409,
      body: { code: "too_many_events" },
    })

    night.store.tables.events = events
    await match.finish()
    await expect(match.substitute(ana, queued, CHANGE)).resolves.toMatchObject({
      status: 409,
      body: { code: "match_not_running" },
    })
  })

  const from = (account: string, where?: Where) =>
    match.send(
      account,
      "POST",
      "/substitutions",
      {
        ...{ clientEventId: CHANGE, outPlayerId: ana, inPlayerId: queued },
        ...{ playedS: 60, seenPauses: [], reason: "none", type: "permanent" },
      },
      where
    )

  it("is only for who operates the match, in its own group and session", async () => {
    night.schedule(ANOTHER_SESSION, { groupId: "other", status: "in_progress" })
    const before = structuredClone(night.store.tables)
    for (const [account, status] of [
      ["", 401],
      ["stranger", 404],
      ["pedro", 403],
      ["visitor", 403],
    ] as const) {
      expect((await from(account)).status).toBe(status)
    }
    for (const where of [
      { slug: "other" },
      { slug: "other", sessionId: ANOTHER_SESSION },
      { sessionId: ANOTHER_SESSION },
      { matchId: UNKNOWN_ID },
      { matchId: "1" },
    ]) {
      expect((await from("ana", where)).status).toBe(404)
    }
    expect(night.store.tables).toEqual(before)

    for (const account of ["mila", "ana", "olga"]) {
      expect((await from(account)).status).toBe(200)
      night.store.tables = structuredClone(before)
    }
  })
})

describe("a pause that arrives late", () => {
  /** Paused at 10, and known only after the change of the second 60. */
  const pauseLate = () =>
    match.send("mila", "POST", "/pause", { clientEventId: PAUSE, playedS: 10 })

  it("never stops the match from changing, undoing and ending", async () => {
    await match.substitute(ana, queued, CHANGE, { type: "temporary" })
    expect((await pauseLate()).status).toBe(200)

    vi.setSystemTime(at(70))
    const again = { type: "temporary", playedS: 10, seenPauses: [PAUSE] }
    const second = await match.substitute(queued, waiting, SECOND, again)
    expect(second.status).toBe(200)
    expect(staysOf(queued)).toEqual([[60, 60]])
    expect((await match.undo(SECOND)).status).toBe(200)
    expect(staysOf(queued)).toEqual([[60, null]])

    await match.score(match.player(1, 0), eventIdOf(9), { playedS: 10 })
    expect((await match.finish()).body.status).toBe("finished")
    expect(staysOf(queued)).toEqual([[60, 60]])
    expect(staysOf(ana)).toEqual([[0, 60]])
  })
})

describe("the match that ends", () => {
  it("in the second of the change shows only who came in", async () => {
    await match.substitute(ana, queued, CHANGE, { type: "temporary" })
    const { body } = await match.finish()

    const shown = body.teams.a.players.map(({ id }: { id: string }) => id)
    expect(shown).toContain(queued)
    expect(shown).not.toContain(ana)
    expect(staysOf(ana)).toEqual([[0, 60]])
  })

  it("lets the admin correct what who left did, in that second", async () => {
    await match.score(match.player(0, 1), SECOND, { playedS: 30 })
    await match.substitute(ana, queued, CHANGE)
    await match.finish()
    const [bia, NEW] = [match.player(0, 1), eventIdOf(9)]

    const corrected = await match.send("ana", "PATCH", `/events/${SECOND}`, {
      ...{ type: "goal", clientEventId: NEW, playerId: ana },
      ...{ isPenalty: false, assistPlayerId: bia },
    })
    expect(corrected.body.events).toMatchObject([
      { type: "substitution" },
      { id: NEW, minuteS: 30, playerId: ana, relatedPlayerId: bia },
    ])

    const late = (minuteS: number) =>
      match.send("ana", "POST", "/events/late", {
        ...{ clientEventId: eventIdOf(10), playerId: ana, minuteS },
        ...{ assistPlayerId: null, isPenalty: true, isOwnGoal: false },
      })
    expect((await late(60)).status).toBe(200)
  })

  it.each(["PATCH", "DELETE"])(
    "does not take a change for something to correct (%s)",
    async (method) => {
      await match.substitute(ana, queued, CHANGE)
      const before = structuredClone(night.store.tables)
      const body = {
        ...{ type: "goal", clientEventId: SECOND, playerId: ana },
        ...{ isPenalty: false, assistPlayerId: null },
      }
      await expect(
        match.send(
          "ana",
          method,
          `/events/${CHANGE}`,
          method === "PATCH" ? body : undefined
        )
      ).resolves.toMatchObject({
        status: 400,
        body: {
          details: {
            fields: {
              eventId: ["Trocas e lesões não são corrigidas por aqui."],
            },
          },
        },
      })
      expect(night.store.tables).toEqual(before)
    }
  )
})
