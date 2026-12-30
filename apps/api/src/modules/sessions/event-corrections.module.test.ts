import { matchSchema, sessionSchema } from "@meujogo/shared"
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

const [GOAL, NEW, OTHER, PAUSE] = [1, 2, 3, 4].map(eventIdOf) as [
  string,
  string,
  string,
  string,
]
const CLOSED = {
  status: 409,
  body: { code: "session_closed", message: "A sessão já foi encerrada." },
}
const invalid = (field: string, text: string) => ({
  status: 400,
  body: { details: { fields: { [field]: [text] } } },
})

let night: SessionsNight
let match: RunningMatch
/** Two of team A and one of team B. */
let ana: string
let bia: string
let caio: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

/** With a goal of team A. */
async function playing(teamCount = 3) {
  match = await RunningMatch.start(night, {}, teamCount)
  ana = match.player(0, 0)
  bia = match.player(0, 1)
  caio = match.player(1, 0)
  vi.setSystemTime(at(60))
  await match.score(ana, GOAL)
}

async function finish(second = 500) {
  vi.setSystemTime(at(second))
  return match.finish()
}

const goalOf = (playerId: string, change: object = {}) => ({
  ...{ type: "goal", clientEventId: NEW, playerId },
  ...{ isPenalty: false, assistPlayerId: null, ...change },
})
const lateOf = (playerId: string, change: object = {}) => ({
  ...{ clientEventId: NEW, playerId, assistPlayerId: null },
  ...{ isPenalty: false, isOwnGoal: false, ...change },
})
const correct = (body: object, account = "ana", eventId = GOAL) =>
  match.send(account, "PATCH", `/events/${eventId}`, body)
const erase = (eventId = GOAL, account = "ana") =>
  match.send(account, "DELETE", `/events/${eventId}`)
const addLate = (body: object, account = "ana") =>
  match.send(account, "POST", "/events/late", body)

const history = () =>
  night.store.tables.events.map(({ event }) => ({
    id: event.clientEventId,
    isVoided: event.isVoided,
    recordedBy: event.recordedBy,
    voidedBy: event.voidedBy,
    replaces: event.replaces,
  }))
const savedMatch = () => night.store.tables.matches[0]

describe("access to the corrections", () => {
  type Call = (account: string, where?: Where) => ReturnType<typeof correct>
  const ROUTES: [string, string[], Call][] = [
    [
      "DELETE /events/last",
      ["mila", "ana", "olga"],
      (account, where) => {
        const path = `/events/last?clientEventId=${eventIdOf(9)}`
        return match.send(account, "DELETE", path, undefined, where)
      },
    ],
    [
      "PATCH /events/:eventId",
      ["ana", "olga"],
      (account, where) =>
        match.send(account, "PATCH", `/events/${GOAL}`, goalOf(bia), where),
    ],
    [
      "DELETE /events/:eventId",
      ["ana", "olga"],
      (account, where) =>
        match.send(account, "DELETE", `/events/${GOAL}`, undefined, where),
    ],
    [
      "POST /events/late",
      ["ana", "olga"],
      (account, where) =>
        match.send(account, "POST", "/events/late", lateOf(bia), where),
    ],
  ]

  it.each(ROUTES)("%s is only for %j", async (_route, allowed, call) => {
    await playing()
    const before = structuredClone(night.store.tables)
    for (const [account, status] of [
      ["", 401],
      ["stranger", 404],
      ["pedro", 403],
      ["mila", 403],
    ] as const) {
      if (allowed.includes(account)) continue
      expect((await call(account)).status).toBe(status)
    }
    expect(night.store.tables).toEqual(before)

    for (const account of allowed) {
      await match.score(ana, eventIdOf(9), { account })
      expect((await call(account)).status).toBe(200)
      night.store.tables = structuredClone(before)
    }
  })

  it.each(ROUTES)(
    "%s answers 404 to a match of another group or session",
    async (_route, _allowed, call) => {
      await playing()
      await match.score(ana, eventIdOf(9), { account: "ana" })
      night.schedule(ANOTHER_SESSION, {
        groupId: "other",
        status: "in_progress",
      })
      const before = structuredClone(night.store.tables)
      for (const where of [
        { slug: "other" },
        { slug: "other", sessionId: ANOTHER_SESSION },
        { sessionId: ANOTHER_SESSION },
        { matchId: UNKNOWN_ID },
        { matchId: "1" },
      ]) {
        expect((await call("ana", where)).status).toBe(404)
      }
      expect(night.store.tables).toEqual(before)
    }
  )
})

describe("PATCH /events/:eventId (UC-15)", () => {
  it("changes the author in a match that ended, and keeps who did what", async () => {
    await playing(2)
    await finish()
    const { teams, members } = structuredClone(night.store.tables)

    const { status, body } = await correct(goalOf(caio))

    expect(status).toBe(200)
    expect(matchSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({
      status: "finished",
      score: { a: 0, b: 1 },
      events: [
        { id: NEW, playerId: caio, teamId: match.teamIds[1], minuteS: 60 },
      ],
      voidedEventIds: [GOAL],
    })
    expect(JSON.stringify(body)).not.toMatch(/voidedBy|recordedBy"|replaces/)
    expect(history()).toEqual([
      {
        ...{ id: GOAL, isVoided: true, recordedBy: "mila" },
        ...{ voidedBy: "ana", replaces: null },
      },
      {
        ...{ id: NEW, isVoided: false, recordedBy: "ana" },
        ...{ voidedBy: null, replaces: GOAL },
      },
    ])
    expect(night.store.tables).toMatchObject({ teams, members })
    const session = sessionSchema.parse(
      (await night.send("pedro", "GET", "")).body
    )
    expect(session.matches).toMatchObject([
      { score: { a: 0, b: 1 }, advancingTeamId: null },
    ])
  })

  it("answers the same when repeated, also after the session is closed", async () => {
    await playing()
    const first = await correct(goalOf(bia))
    expect(await correct(goalOf(caio))).toEqual(first)
    night.turnInto("closed")
    expect((await correct(goalOf(bia))).status).toBe(200)
    expect(history()).toHaveLength(2)
  })

  it("corrects once when two admins do it at the same time", async () => {
    await playing()
    const answers = await Promise.all([
      correct(goalOf(bia)),
      correct(goalOf(caio, { clientEventId: OTHER }), "olga"),
    ])
    expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 404])
    expect(history().filter(({ isVoided }) => !isVoided)).toHaveLength(1)
  })

  it("does not take the id of another event for a repeated request", async () => {
    await playing()
    await match.score(ana, OTHER)
    await expect(
      correct(goalOf(bia, { clientEventId: OTHER }))
    ).resolves.toMatchObject(invalid("clientEventId", "Lance inválido."))
    expect(history().some(({ isVoided }) => isVoided)).toBe(false)
  })

  it("keeps the assist that came in while the admin was changing the author", async () => {
    await playing()
    const assist = { assistPlayerId: bia }
    await match.send("mila", "PUT", `/events/${GOAL}/assist`, assist)

    const { body } = await correct(
      goalOf(match.player(0, 2), { assistPlayerId: undefined })
    )

    expect(body.events).toMatchObject([
      { id: NEW, playerId: match.player(0, 2), relatedPlayerId: bia },
    ])
  })

  it("creates nothing when nothing changes", async () => {
    await playing()
    const { status, body } = await correct(goalOf(ana))
    expect(status).toBe(200)
    expect(body.events).toMatchObject([{ id: GOAL }])
    expect(history()).toHaveLength(1)
  })

  it("answers 404 to one that was voided, and refuses who was not there", async () => {
    await playing()
    const waiting = match.player(2)
    await expect(correct(goalOf(waiting))).resolves.toMatchObject({
      status: 409,
      body: { code: "player_not_on_field" },
    })
    await erase()
    expect((await correct(goalOf(bia))).status).toBe(404)
  })
})

describe("DELETE /events/:eventId", () => {
  it("voids the event of anybody, once", async () => {
    await playing()
    const first = await erase()
    expect(first.body).toMatchObject({
      ...{ events: [], voidedEventIds: [GOAL], score: { a: 0, b: 0 } },
    })
    expect(await erase(GOAL, "olga")).toEqual(first)
    expect(history()).toMatchObject([{ isVoided: true, voidedBy: "ana" }])
    expect((await erase(UNKNOWN_ID)).status).toBe(404)
  })
})

describe("POST /events/late", () => {
  it("adds a goal without a minute to a match that ended, once", async () => {
    await playing(2)
    await finish()
    const first = await addLate(lateOf(caio))
    expect(first).toMatchObject({
      status: 200,
      body: {
        score: { a: 1, b: 1 },
        events: [{ id: GOAL }, { id: NEW, minuteS: null, playerId: caio }],
      },
    })
    expect(await addLate(lateOf(ana))).toEqual(first)
    expect(history()).toHaveLength(2)
  })

  it("takes an own goal in a running match, up to the time played", async () => {
    await playing()
    const ownGoal = lateOf(caio, { isOwnGoal: true })
    await expect(addLate({ ...ownGoal, minuteS: 61 })).resolves.toMatchObject(
      invalid("minuteS", "O minuto não pode passar do tempo jogado.")
    )
    const { body } = await addLate({ ...ownGoal, minuteS: 60 })
    expect(body).toMatchObject({ status: "in_progress", score: { a: 2, b: 0 } })
  })
})

describe("the limits of a correction", () => {
  it("are the session in progress", async () => {
    await playing()
    await finish()
    night.turnInto("closed")
    const before = structuredClone(night.store.tables)
    for (const answer of [
      await correct(goalOf(bia)),
      await erase(),
      await addLate(lateOf(bia)),
    ]) {
      expect(answer).toEqual(CLOSED)
    }
    expect(night.store.tables).toEqual(before)
  })

  it("are 300 events, with the voided ones", async () => {
    await playing()
    const [row] = night.store.tables.events
    if (!row) throw new Error("No goal")
    for (let number = 1; number < 300; number++) {
      const clientEventId = eventIdOf(1_000 + number)
      const event = { ...row.event, clientEventId, isVoided: true }
      night.store.tables.events.push({ ...row, event })
    }
    for (const answer of [
      await correct(goalOf(bia)),
      await addLate(lateOf(bia)),
    ]) {
      expect(answer).toMatchObject({
        status: 409,
        body: { code: "too_many_events" },
      })
    }
    expect((await erase()).status).toBe(200)
  })
})

describe("what a correction changes in the end of the first match", () => {
  it("finishes the one that waits for a tiebreak when it is no longer a draw", async () => {
    await playing()
    await match.score(caio, OTHER)
    vi.setSystemTime(at(100))
    const pause = { clientEventId: PAUSE, playedS: 100 }
    await match.send("mila", "POST", "/pause", pause)
    const { store } = night
    store.tables.setups = store.tables.setups.map((setup) => ({
      ...setup,
      goalkeepers: [
        ...setup.goalkeepers.slice(0, 1),
        { slot: { side: "b" }, playerId: match.player(2) },
      ],
    }))
    vi.setSystemTime(at(200))
    await match.send("olga", "POST", "/finish")
    expect(savedMatch()?.status).toBe("awaiting_tiebreak")

    vi.setSystemTime(at(300))
    const { body } = await erase(OTHER)

    expect(body).toMatchObject({
      status: "finished",
      endedAt: at(200).toISOString(),
      score: { a: 1, b: 0 },
      pauses: [{ resumedAt: at(200).toISOString() }],
    })
    expect(savedMatch()).toMatchObject({
      ...{ advancingTeamId: null, endedBy: { userId: "olga" } },
    })
    const { participations, setups } = store.tables
    expect(new Set(participations.map(({ leftAtS }) => leftAtS))).toEqual(
      new Set([100])
    )
    expect(setups[0]?.goalkeepers).toMatchObject([
      { playerId: match.keepers[0] },
    ])
  })

  it("goes on waiting while it is still a draw", async () => {
    await playing()
    await match.score(caio, OTHER)
    await finish()
    const { body } = await correct(goalOf(bia))
    expect(body).toMatchObject({
      status: "awaiting_tiebreak",
      score: { a: 1, b: 1 },
    })
  })

  it("keeps who had won when the win becomes a draw", async () => {
    await playing()
    await finish()
    const { body } = await erase()
    expect(body).toMatchObject({
      ...{ status: "finished", advancingTeamId: match.teamIds[0] },
      score: { a: 0, b: 0 },
    })
  })
})
