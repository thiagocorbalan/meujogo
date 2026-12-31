import { randomUUID } from "node:crypto"
import { rankScorers, type Score } from "@meujogo/engines"
import { EXAMPLE_MATCH } from "@meujogo/engines/testing"
import {
  MAX_PAUSES,
  apiErrorSchema,
  matchSchema,
  sessionSchema,
  type Match,
  type MatchEvent,
} from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  TONIGHT,
  UNKNOWN_ID,
} from "../../testing/sessions-night.js"
import type { SessionStatus } from "./domain/session-status.js"
import type { SessionConfig } from "./domain/session.js"

const eventIdOf = (number: number) =>
  `6c1d0b7a-9e2f-4b8c-a5d4-${String(number).padStart(12, "0")}`

const GOAL = eventIdOf(1)
const ANOTHER_EVENT = eventIdOf(2)
const PAUSE = eventIdOf(3)
const SECOND_PAUSE = eventIdOf(4)
const ASSISTS_OFF = { assistsEnabled: false }

const NOT_RUNNING = {
  code: "match_not_running",
  message: "Essa partida já acabou.",
}
const NOT_ON_FIELD = {
  code: "player_not_on_field",
  message: "Essa pessoa não estava em campo.",
}
const NOT_ALLOWED = {
  code: "assist_not_allowed",
  message: "Esse lance não tem assistência.",
}
const ALREADY_SET = {
  code: "assist_already_set",
  message: "Esse gol já tem assistência. Só o admin muda.",
}
const FORBIDDEN = expect.objectContaining({ code: "forbidden" })
const NOT_FOUND = expect.objectContaining({ code: "not_found" })

let night: SessionsNight
let store: InMemoryAttendance
let id: string
let teamIds: string[]
let keepers: string[]
/** Of the field: two of team A, one of team B and one of the team that waits. */
let ana: string
let bia: string
let caio: string
let duda: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const at = (second: number) => new Date(NOON.getTime() + second * 1000)
/** The clock of the server, in seconds from the start of the first match. */
const goTo = (second: number) => vi.setSystemTime(at(second))

const team = (index: number) => String(teamIds[index])
const keeper = (index: number) => String(keepers[index])
const memberOf = (index: number, place: number) =>
  String(
    store.tables.members.filter(({ teamId }) => teamId === team(index))[place]
      ?.playerId
  )

/** The first match, with a goalkeeper on each side, read at its second 60. */
async function playing(config: Partial<SessionConfig> = {}, teamCount = 3) {
  ;({ teamIds, keepers } = night.drawTeams(
    // Nobody has to leave between two matches.
    { leftoverPolicy: "substitution_only", ...config },
    teamCount
  ))
  ana = memberOf(0, 0)
  bia = memberOf(0, 1)
  caio = memberOf(1, 0)
  duda = teamCount > 2 ? memberOf(2, 0) : UNKNOWN_ID
  store.tables.setups = [
    {
      groupId: "racha",
      sessionId: TONIGHT,
      firstMatch: { teamAId: team(0), teamBId: team(1) },
      goalkeepers: [
        { slot: { side: "a" }, playerId: keeper(0) },
        { slot: { side: "b" }, playerId: keeper(1) },
      ],
    },
  ]
  id = await start(0, 1)
  goTo(60)
}

async function start(teamA: number, teamB: number): Promise<string> {
  const { status, body } = await night.send("mila", "POST", "/matches", {
    teamAId: team(teamA),
    teamBId: team(teamB),
  })
  expect(status).toBe(201)
  return body.id
}

interface Sent {
  account?: string
  matchId?: string
  slug?: string
  sessionId?: string
}

const record = (
  body: object,
  { account = "mila", matchId = id, ...where }: Sent = {}
) => night.send(account, "POST", `/matches/${matchId}/events`, body, where)

const goalOf = (playerId: string, change: object = {}) => ({
  type: "goal",
  clientEventId: GOAL,
  playedS: 60,
  seenPauses: [],
  playerId,
  isPenalty: false,
  ...change,
})
const ownGoalOf = (playerId: string, change: object = {}) => ({
  type: "own_goal",
  clientEventId: GOAL,
  playedS: 60,
  seenPauses: [],
  playerId,
  ...change,
})
const missedBy = (playerId: string, result: string) => ({
  ...ownGoalOf(playerId),
  type: "missed_penalty",
  result,
})

const assist = (
  assistPlayerId: string,
  {
    account = "mila",
    matchId = id,
    eventId = GOAL,
    ...where
  }: Sent & {
    eventId?: string
  } = {}
) =>
  night.send(
    account,
    "PUT",
    `/matches/${matchId}/events/${eventId}/assist`,
    { assistPlayerId },
    where
  )

const finish = (account = "ana") =>
  night.send(account, "POST", `/matches/${id}/finish`)

type Answer = Awaited<ReturnType<typeof record>>

/** The match of an accepted command, as the contract has it. */
function accepted({ status, body }: Answer): Match {
  expect(body).toMatchObject({ id: expect.any(String) })
  expect(status).toBe(200)
  expect(matchSchema.parse(body)).toEqual(body)
  return body
}

/** Refused, and nothing was written. */
async function expectRefused(
  call: () => Promise<Answer>,
  status: number,
  error: unknown
) {
  const before = structuredClone(store.tables)
  const response = await call()
  expect(response).toEqual({ status, body: error })
  expect(apiErrorSchema.parse(response.body)).toEqual(response.body)
  expect(store.tables).toEqual(before)
}

const read = async (account = "pedro", matchId = id) =>
  accepted(await night.send(account, "GET", `/matches/${matchId}`))

const invalid = (field: string, text: string) => ({
  code: "validation_failed",
  message: "Confira os campos e tente de novo.",
  details: { fields: { [field]: [text] } },
})

const setEvents = (change: object) => {
  store.tables.events = store.tables.events.map((row) => ({
    ...row,
    event: { ...row.event, ...change },
  }))
}

describe("access to the events of a match", () => {
  const ROUTES = [
    [
      "POST /events",
      (sent: Sent) =>
        record(goalOf(caio, { clientEventId: ANOTHER_EVENT }), sent),
    ],
    ["PUT /events/:eventId/assist", (sent: Sent) => assist(bia, sent)],
  ] as const

  describe.each(ROUTES)("%s", (_route, call) => {
    beforeEach(async () => {
      await playing()
      await record(goalOf(ana))
    })

    it.each(["mila", "ana", "olga"])("%s is accepted", async (account) => {
      accepted(await call({ account }))
    })

    it.each([
      ["", 401, "unauthenticated"],
      ["stranger", 404, "not_found"],
      ["pedro", 403, "forbidden"],
    ])("%j receives %i", async (account, status, code) => {
      await expectRefused(
        () => call({ account }),
        status,
        expect.objectContaining({ code })
      )
    })

    it("answers 404 to a match of another group or session, unknown or malformed", async () => {
      night.schedule(ANOTHER_SESSION, {
        groupId: "other",
        status: "in_progress",
      })
      const ofRacha = night.newId()
      night.schedule(ofRacha, { status: "drawn" })

      for (const sent of [
        { slug: "other" },
        { slug: "other", sessionId: ANOTHER_SESSION },
        { sessionId: ANOTHER_SESSION },
        { sessionId: ofRacha },
        { sessionId: "1" },
        { matchId: UNKNOWN_ID },
        { matchId: "1" },
      ]) {
        await expectRefused(
          () => call({ account: "ana", ...sent }),
          404,
          NOT_FOUND
        )
      }
    })
  })
})

describe("POST /events", () => {
  it("records a goal, and answers the match with it and the score", async () => {
    await playing()

    const match = accepted(await record(goalOf(ana)))

    const goal: MatchEvent = {
      id: GOAL,
      type: "goal",
      minuteS: 60,
      teamId: team(0),
      playerId: ana,
      relatedPlayerId: null,
      isPenalty: false,
      recordedByMe: true,
    }
    expect(match.events).toEqual([goal])
    expect(match.score).toEqual({ a: 1, b: 0 })
    expect((await read()).events).toEqual([{ ...goal, recordedByMe: false }])
  })

  it("tells nobody whose account recorded it", async () => {
    await playing()
    await record(goalOf(ana))
    expect(JSON.stringify(await read())).not.toMatch(/mila|recordedBy"|created/)
  })

  it("has the score of each match in the session", async () => {
    await playing({}, 2)
    await record(goalOf(ana))
    await finish()
    const second = await start(1, 0)
    await record(goalOf(ana, { playedS: 0 }), { matchId: second })
    await record(ownGoalOf(ana, { playedS: 0, clientEventId: ANOTHER_EVENT }), {
      matchId: second,
    })

    const { body } = await night.send("pedro", "GET", "")

    expect(sessionSchema.parse(body)).toEqual(body)
    expect(body.matches.map(({ score }: { score: Score }) => score)).toEqual([
      { a: 1, b: 0 },
      { a: 1, b: 1 },
    ])
  })

  it("adds an own goal to the other team, and leaves out what was voided", async () => {
    await playing()
    const match = accepted(await record(ownGoalOf(ana)))
    expect(match.score).toEqual({ a: 0, b: 1 })
    expect(match.events).toMatchObject([
      { type: "own_goal", teamId: team(0), playerId: ana },
    ])

    setEvents({ isVoided: true })
    expect(await read()).toMatchObject({ events: [], score: { a: 0, b: 0 } })
  })

  it("ends the example match with the score of the engines", async () => {
    const { teams, stays, commands, score } = EXAMPLE_MATCH
    const ref = { groupId: "racha", sessionId: TONIGHT, matchId: UNKNOWN_ID }
    night.turnInto("in_progress")
    for (const [index, teamId] of [teams.teamAId, teams.teamBId].entries()) {
      store.tables.teams.push({
        id: teamId,
        sessionId: TONIGHT,
        name: "Time",
        colorName: "Preto",
        colorHex: "#1C1426",
        position: index + 1,
      })
    }
    store.tables.matches.push({
      ...ref,
      ...teams,
      id: UNKNOWN_ID,
      number: 1,
      status: "in_progress",
      advancingTeamId: null,
      startedAt: at(0),
      endedAt: null,
      pauses: [],
    })
    store.tables.participations.push(
      ...stays.map((stay) => ({ id: randomUUID(), ...ref, ...stay }))
    )
    const MATCH = `/matches/${UNKNOWN_ID}`

    for (const { at: second, command } of commands) {
      goTo(second)
      const { type } = command
      const answer =
        type === "assist"
          ? await assist(command.assistPlayerId, {
              matchId: UNKNOWN_ID,
              eventId: command.goalEventId,
            })
          : type === "pause" || type === "resume"
            ? await night.send("mila", "POST", `${MATCH}/${type}`, command)
            : await record(command, { matchId: UNKNOWN_ID })
      accepted(answer)
    }

    const match = await read("pedro", UNKNOWN_ID)
    expect(match.score).toEqual(score)
    expect(match.events).toHaveLength(9)
  })

  describe("when it is repeated", () => {
    beforeEach(() => playing())

    it("answers the same, and records nothing else", async () => {
      const first = accepted(await record(goalOf(ana)))
      const again = accepted(await record(goalOf(ana)))
      expect(again).toEqual(first)
      expect(store.tables.events).toHaveLength(1)
    })

    it("at the same time, records it once", async () => {
      const answers = await Promise.all(
        Array.from({ length: 5 }, () => record(goalOf(ana)))
      )
      for (const answer of answers) {
        expect(accepted(answer)).toEqual(answers[0]?.body)
      }
      expect(store.tables.events).toHaveLength(1)
    })

    it("keeps the first one, whatever the next one says and whoever sends it", async () => {
      const { events } = accepted(await record(goalOf(ana)))
      await record(ownGoalOf(caio, { playedS: 5_000 }))
      await record(goalOf(caio), { account: "ana" })
      expect((await read("mila")).events).toEqual(events)
    })

    it("neither comes back nor is recorded again after it was voided", async () => {
      await record(goalOf(ana))
      setEvents({ isVoided: true })
      const match = accepted(await record(goalOf(ana)))
      expect(match).toMatchObject({ events: [], score: { a: 0, b: 0 } })
      expect(store.tables.events).toHaveLength(1)
    })

    it("answers the match as it is, also after the end", async () => {
      await record(goalOf(ana))
      await finish()
      const match = accepted(await record(goalOf(ana)))
      expect(match).toMatchObject({ status: "finished", score: { a: 1, b: 0 } })
    })
  })

  it("is another event in another match, group or account", async () => {
    await playing({}, 2)
    await record(goalOf(ana))
    await finish()
    const second = await start(1, 0)
    const inSecond = goalOf(caio, { playedS: 0 })
    accepted(await record(inSecond, { matchId: second, account: "ana" }))

    const ofOther = copyToOtherGroup()
    accepted(await record(inSecond, { ...ofOther, account: "olga" }))

    expect(store.tables.events).toHaveLength(3)
    expect((await read()).score).toEqual({ a: 1, b: 0 })
    expect((await read("pedro", second)).score).toEqual({ a: 1, b: 0 })
  })

  it("counts the goal of a goalkeeper for the team on that side, after the teams change sides", async () => {
    await playing({}, 2)
    const first = accepted(await record(goalOf(keeper(0))))
    expect(first.events[0]?.teamId).toBe(team(0))
    expect(first.score).toEqual({ a: 1, b: 0 })
    await finish()

    const second = await start(1, 0)
    const match = accepted(
      await record(goalOf(keeper(0), { playedS: 0 }), { matchId: second })
    )
    expect(match.events[0]?.teamId).toBe(team(1))
    expect(match.score).toEqual({ a: 1, b: 0 })
  })

  it("accepts a goal after the time is up, until somebody ends the match", async () => {
    await playing()
    goTo(700)
    const match = accepted(await record(goalOf(ana, { playedS: 700 })))
    expect(match.events[0]?.minuteS).toBe(700)
    await finish()
    await expectRefused(
      () => record(goalOf(ana, { clientEventId: ANOTHER_EVENT })),
      409,
      NOT_RUNNING
    )
  })

  it("accepts a goal while the match is paused, with the played time", async () => {
    await playing()
    await night.send("mila", "POST", `/matches/${id}/pause`, {
      clientEventId: PAUSE,
      playedS: 60,
    })
    goTo(300)
    const match = accepted(await record(goalOf(ana, { seenPauses: [PAUSE] })))
    expect(match.events[0]?.minuteS).toBe(60)
    await expectRefused(
      () =>
        record(
          goalOf(ana, {
            clientEventId: ANOTHER_EVENT,
            playedS: 300,
            seenPauses: [PAUSE],
          })
        ),
      400,
      invalid("playedS", "Tempo de jogo inválido.")
    )
  })

  describe("from a device that missed a pause", () => {
    const pause = (clientEventId: string, playedS: number) =>
      night.send("ana", "POST", `/matches/${id}/pause`, {
        clientEventId,
        playedS,
      })
    const resume = (
      clientEventId: string,
      playedS: number,
      pausedForS: number
    ) =>
      night.send("ana", "POST", `/matches/${id}/resume`, {
        clientEventId,
        playedS,
        pausedForS,
      })
    const minuteOf = async (body: object) =>
      accepted(await record(body)).events.at(-1)?.minuteS

    beforeEach(async () => {
      await playing()
      accepted(await pause(PAUSE, 60))
    })

    it.each(["goal", "own_goal", "missed_penalty"])(
      "records a %s in the second in which the time stopped",
      async (type) => {
        goTo(660)
        const late = { ...goalOf(ana, { playedS: 660 }), type, result: "saved" }
        expect(await minuteOf(late)).toBe(60)
        expect((await read()).events).toMatchObject([{ type, minuteS: 60 }])
      }
    )

    it("tells an event of the pause from one after the resume", async () => {
      goTo(660)
      accepted(await resume(PAUSE, 60, 600))
      goTo(900)
      expect(await minuteOf(goalOf(ana, { playedS: 300 }))).toBe(60)
      const after = { clientEventId: ANOTHER_EVENT, playedS: 700 }
      expect(await minuteOf(goalOf(ana, after))).toBe(100)
    })

    it("knows which of two pauses it missed", async () => {
      goTo(100)
      accepted(await resume(PAUSE, 60, 40))
      goTo(160)
      accepted(await pause(SECOND_PAUSE, 120))
      goTo(400)
      const known = { playedS: 200, seenPauses: [PAUSE.toUpperCase()] }
      expect(await minuteOf(goalOf(ana, known))).toBe(120)
    })

    it("ignores a repeated pause, and one that the match does not have", async () => {
      goTo(300)
      const seenPauses = [UNKNOWN_ID, UNKNOWN_ID]
      expect(await minuteOf(goalOf(ana, { playedS: 62, seenPauses }))).toBe(60)
    })

    it("refuses a second that it cannot have seen", async () => {
      goTo(300)
      for (const change of [
        { playedS: 306 },
        { playedS: 306, seenPauses: [UNKNOWN_ID] },
        { playedS: 66, seenPauses: [PAUSE] },
      ]) {
        await expectRefused(
          () => record(goalOf(ana, change)),
          400,
          invalid("playedS", "Tempo de jogo inválido.")
        )
      }
    })

    it("refuses the event after the end", async () => {
      goTo(300)
      await finish()
      await expectRefused(
        () => record(goalOf(ana, { playedS: 200 })),
        409,
        NOT_RUNNING
      )
    })

    it("changes nothing when it is repeated with other pauses", async () => {
      goTo(300)
      const first = accepted(await record(goalOf(ana, { playedS: 300 })))
      const again = goalOf(ana, { playedS: 300, seenPauses: [PAUSE] })
      expect(accepted(await record(again))).toEqual(first)
      expect(store.tables.events).toHaveLength(1)
    })
  })

  it.each([
    ["more than a match can have", Array(MAX_PAUSES + 1).fill(PAUSE)],
    ["none, instead of an empty list", undefined],
  ])("refuses as pauses %s", async (_what, seenPauses) => {
    await playing()
    await expectRefused(
      () => record(goalOf(ana, { seenPauses })),
      400,
      invalid("seenPauses", "Pausa inválida.")
    )
  })

  it("keeps the second of the server for a device that is ahead, up to 5 seconds", async () => {
    await playing()
    await expectRefused(
      () => record(goalOf(ana, { playedS: 66 })),
      400,
      invalid("playedS", "Tempo de jogo inválido.")
    )
    const match = accepted(await record(goalOf(ana, { playedS: 65 })))
    expect(match.events[0]?.minuteS).toBe(60)
  })

  it.each(["goal", "own_goal", "missed_penalty"])(
    "refuses a %s of who is not on the field",
    async (type) => {
      await playing()
      for (const playerId of [duda, UNKNOWN_ID]) {
        const request = { ...goalOf(playerId), type, result: "saved" }
        await expectRefused(() => record(request), 409, NOT_ON_FIELD)
      }
    }
  )

  it("refuses a body that is not of an event", async () => {
    await playing()
    await expectRefused(
      () => record({ ...goalOf(ana), type: "injury" }),
      400,
      invalid("type", "Lance inválido.")
    )
  })

  it("refuses the event that goes over the limit, but not a repeated one", async () => {
    await playing()
    for (let number = 0; number < 300; number++) {
      store.tables.events.push({
        groupId: "racha",
        sessionId: TONIGHT,
        matchId: id,
        event: {
          type: "goal",
          clientEventId: eventIdOf(1_000 + number),
          minuteS: 0,
          teamId: team(0),
          playerId: ana,
          relatedPlayerId: null,
          isPenalty: false,
          isVoided: number % 2 === 0,
          recordedBy: "mila",
          voidedBy: null,
          replaces: null,
        },
      })
    }
    await expectRefused(() => record(goalOf(ana)), 409, {
      code: "too_many_events",
      message: "Essa partida já teve lances demais.",
    })
    accepted(await record(goalOf(ana, { clientEventId: eventIdOf(1_000) })))
  })

  it("leaves every scorer with a participation in that match and team", async () => {
    await playing({}, 2)
    for (const [index, playerId] of [
      ana,
      caio,
      keeper(0),
      keeper(1),
    ].entries()) {
      accepted(
        await record(goalOf(playerId, { clientEventId: eventIdOf(10 + index) }))
      )
    }
    const { score } = await read()
    const { participations, events } = store.tables

    for (const { matchId, event } of events) {
      expect(participations).toContainEqual(
        expect.objectContaining({
          matchId,
          playerId: event.playerId,
          teamId: event.teamId,
        })
      )
    }
    const ranking = rankScorers({
      matches: [
        {
          id,
          teamAId: team(0),
          teamBId: team(1),
          goalsA: score.a,
          goalsB: score.b,
        },
      ],
      participations,
      goals: events.map(({ event }) => ({
        ...event,
        isOwnGoal: event.type === "own_goal",
      })),
    })
    expect(ranking).toHaveLength(4)
  })
})

describe("a penalty", () => {
  beforeEach(() => playing())

  it("that was scored is a goal", async () => {
    const match = accepted(await record(goalOf(ana, { isPenalty: true })))
    expect(match.events).toMatchObject([{ type: "goal", isPenalty: true }])
    expect(match.score).toEqual({ a: 1, b: 0 })
  })

  it("that was saved credits the goalkeeper of the other team", async () => {
    const match = accepted(await record(missedBy(ana, "saved")))
    expect(match.events).toMatchObject([
      { type: "missed_penalty", result: "saved", relatedPlayerId: keeper(1) },
    ])
    expect(match.score).toEqual({ a: 0, b: 0 })
  })

  it("that was saved without a goalkeeper credits nobody", async () => {
    store.tables.participations = store.tables.participations.filter(
      ({ playerId }) => playerId !== keeper(1)
    )
    const match = accepted(await record(missedBy(ana, "saved")))
    expect(match.events).toMatchObject([
      { result: "saved", relatedPlayerId: null },
    ])
  })

  it("that went out credits nobody", async () => {
    const match = accepted(await record(missedBy(ana, "off_target")))
    expect(match.events).toMatchObject([
      { result: "off_target", relatedPlayerId: null },
    ])
    expect(match.score).toEqual({ a: 0, b: 0 })
  })
})

describe.each([
  [
    "with the goal",
    (assistPlayerId: string) => record(goalOf(ana, { assistPlayerId })),
  ],
  [
    "after the goal",
    async (assistPlayerId: string) => {
      if (store.tables.events.length === 0) await record(goalOf(ana))
      return assist(assistPlayerId)
    },
  ],
])("the assist that comes %s", (when, assistBy) => {
  const isLater = when === "after the goal"

  it("is of a teammate on the field", async () => {
    await playing()
    const match = accepted(await assistBy(bia))
    expect(match.events).toMatchObject([{ id: GOAL, relatedPlayerId: bia }])
    expect(match.score).toEqual({ a: 1, b: 0 })
  })

  it.each([
    ["who scored", () => ana, NOT_ALLOWED],
    ["an opponent", () => caio, NOT_ALLOWED],
    ["who is off the field", () => duda, NOT_ON_FIELD],
    ["who is not of the group", () => UNKNOWN_ID, NOT_ON_FIELD],
  ])("is not of %s", async (_who, playerId, error) => {
    await playing()
    if (isLater) await record(goalOf(ana))
    await expectRefused(() => assistBy(playerId()), 409, error)
  })

  it("is refused when the group does not mark assists", async () => {
    await playing(ASSISTS_OFF)
    if (isLater) await record(goalOf(ana))
    await expectRefused(() => assistBy(bia), 409, NOT_ALLOWED)
  })
})

describe("PUT /events/:eventId/assist", () => {
  it("is refused for a penalty and for an own goal", async () => {
    await playing()
    await expectRefused(
      () => record(goalOf(ana, { isPenalty: true, assistPlayerId: bia })),
      409,
      NOT_ALLOWED
    )
    await record(goalOf(ana, { isPenalty: true }))
    await record(ownGoalOf(ana, { clientEventId: ANOTHER_EVENT }))
    for (const eventId of [GOAL, ANOTHER_EVENT]) {
      await expectRefused(() => assist(bia, { eventId }), 409, NOT_ALLOWED)
    }
  })

  it.each([
    ["mila", "another moderator recorded the goal", "ana"],
    ["mila", "the account that recorded it was deleted", null],
  ])("%s is refused when %s", async (account, _why, recordedBy) => {
    await playing()
    await record(goalOf(ana))
    setEvents({ recordedBy })
    await expectRefused(() => assist(bia, { account }), 403, FORBIDDEN)
    accepted(await assist(bia, { account: "olga" }))
    await expectRefused(() => assist(bia, { account }), 403, FORBIDDEN)
  })

  it("after the end is only for the admin, while the session is open", async () => {
    await playing()
    await record(goalOf(ana))
    await finish()
    await expectRefused(() => assist(bia), 409, NOT_RUNNING)
    const match = accepted(await assist(bia, { account: "ana" }))
    expect(match.events).toMatchObject([{ relatedPlayerId: bia }])
  })

  it.each<SessionStatus>(["closed", "voided"])(
    "is for nobody in a %s session",
    async (status) => {
      await playing()
      await record(goalOf(ana))
      await finish()
      night.turnInto(status)
      for (const account of ["mila", "ana", "olga"]) {
        await expectRefused(() => assist(bia, { account }), 409, {
          code: "invalid_transition",
          message: "Isso não dá mais para fazer neste jogo.",
        })
      }
    }
  )

  it("does not change the one that is there, not even for the admin", async () => {
    await playing()
    await record(goalOf(ana, { assistPlayerId: bia }))
    for (const account of ["mila", "ana"]) {
      await expectRefused(
        () => assist(keeper(0), { account }),
        409,
        ALREADY_SET
      )
    }
  })

  it("repeated, answers the match as it is, also after the end", async () => {
    await playing()
    await record(goalOf(ana))
    const first = accepted(await assist(bia))
    expect(accepted(await assist(bia))).toEqual(first)
    expect(accepted(await assist(bia, { account: "ana" })).score).toEqual(
      first.score
    )
    await finish()
    expect(accepted(await assist(bia)).events).toEqual(first.events)
  })

  it("two different ones at the same time leave the first", async () => {
    await playing()
    await record(goalOf(ana))
    const answers = await Promise.all([
      assist(bia),
      assist(keeper(0), { account: "ana" }),
    ])
    expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 409])
    const winner = answers.find(({ status }) => status === 200)
    expect((await read("mila")).events[0]?.relatedPlayerId).toBe(
      winner?.body.events[0].relatedPlayerId
    )
  })

  it("does not find a goal that is unknown, malformed or voided", async () => {
    await playing()
    await record(goalOf(ana))
    for (const eventId of [ANOTHER_EVENT, "1"]) {
      await expectRefused(
        () => assist(bia, { eventId, account: "ana" }),
        404,
        NOT_FOUND
      )
    }
    setEvents({ isVoided: true })
    await expectRefused(() => assist(bia), 404, NOT_FOUND)
  })

  it("does not reach the goal of another match or group by its id", async () => {
    await playing({}, 2)
    await record(goalOf(ana))
    const ofOther = copyToOtherGroup()
    await finish()
    const second = await start(0, 1)

    for (const where of [ofOther, { matchId: second }]) {
      await expectRefused(
        () => assist(bia, { ...where, account: "ana" }),
        404,
        NOT_FOUND
      )
    }
  })

  it("refuses a body without the player", async () => {
    await playing()
    await expectRefused(
      () => assist("bia"),
      400,
      invalid("assistPlayerId", "Jogador inválido.")
    )
  })
})

describe("the end of a match with goals", () => {
  it("of the first one with a winner needs no tiebreak", async () => {
    await playing()
    await record(goalOf(ana))
    expect(accepted(await finish())).toMatchObject({
      status: "finished",
      score: { a: 1, b: 0 },
    })
  })

  it("of the first one with a draw waits for the tiebreak", async () => {
    await playing()
    await record(goalOf(ana))
    await record(ownGoalOf(bia, { clientEventId: ANOTHER_EVENT }))
    expect(accepted(await finish())).toMatchObject({
      status: "awaiting_tiebreak",
      score: { a: 1, b: 1 },
    })
  })

  it("does not count what was voided", async () => {
    await playing()
    await record(goalOf(ana))
    setEvents({ isVoided: true })
    expect(accepted(await finish()).status).toBe("awaiting_tiebreak")
  })

  it("at the same time as a goal, has it or refuses it", async () => {
    await playing()
    const [goal, end] = await Promise.all([record(goalOf(ana)), finish()])
    const { score, status } = await read()
    expect(end.status).toBe(200)
    expect([goal.status, status, score.a]).toEqual(
      goal.status === 200 ? [200, "finished", 1] : [409, "awaiting_tiebreak", 0]
    )
  })
})

/** The first match, with its teams and players, in a session of the group "other". */
function copyToOtherGroup() {
  const matchId = night.newId()
  const ref = { groupId: "other", sessionId: ANOTHER_SESSION }
  night.schedule(ANOTHER_SESSION, { groupId: "other", status: "in_progress" })
  const { matches, participations, teams } = store.tables
  const running = { status: "in_progress", endedAt: null } as const
  store.tables.matches = [
    ...matches,
    ...matches
      .filter((match) => match.id === id)
      .map((match) => ({ ...match, ...ref, ...running, id: matchId })),
  ]
  store.tables.participations = [
    ...participations,
    ...participations
      .filter((row) => row.matchId === id)
      .map((row) => ({ ...row, ...ref, matchId, leftAtS: null })),
  ]
  store.tables.teams = [
    ...teams,
    ...teams.map((row) => ({ ...row, sessionId: ANOTHER_SESSION })),
  ]
  return { slug: "other", sessionId: ANOTHER_SESSION, matchId }
}
