import { matchSchema, nextMatchSchema } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import { RunningMatch, at, eventIdOf } from "../../testing/running-match.js"
import { NOON, SessionsNight, TONIGHT } from "../../testing/sessions-night.js"

const [GOAL, NEW, CHANGE] = [1, 2, 3].map(eventIdOf) as [string, string, string]
const END = at(500).toISOString()

let night: SessionsNight
let store: InMemoryAttendance
let match: RunningMatch

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const team = (index: number) => String(match.teamIds[index])
const savedMatch = () => store.tables.matches[0]
const outsideTheMatch = () => {
  const { members, answers, setups, participations } = store.tables
  return structuredClone({ members, answers, setups, participations })
}

/** The first match, that team A wins by a goal. */
async function won(teamCount = 3) {
  match = await RunningMatch.start(night, {}, teamCount)
  vi.setSystemTime(at(60))
  await match.score(match.player(0), GOAL)
  vi.setSystemTime(at(500))
  await match.finish()
  vi.setSystemTime(at(700))
}

const erase = (eventId = GOAL) =>
  match.send("ana", "DELETE", `/events/${eventId}`)
const addLate = (index: number, clientEventId = NEW) =>
  match.send("ana", "POST", "/events/late", {
    ...{ clientEventId, playerId: match.player(index), assistPlayerId: null },
    ...{ isPenalty: false, isOwnGoal: false },
  })
const missInstead = () =>
  match.send("ana", "PATCH", `/events/${GOAL}`, {
    ...{ type: "missed_penalty", clientEventId: NEW },
    ...{ playerId: match.player(0), result: "off_target" },
  })
const settle = (choice: object, account = "mila") =>
  match.send(account, "POST", "/tiebreak", { endedAt: END, ...choice })
const choose = (index: number, account = "mila") =>
  settle({ action: "advance", teamId: team(index) }, account)
const start = (a: number, b: number) =>
  night.send("mila", "POST", "/matches", {
    ...{ teamAId: team(a), teamBId: team(b) },
  })
const nextMatch = async () =>
  nextMatchSchema.parse((await night.send("mila", "GET", "/next-match")).body)

describe("a win of the first match that a correction turns into a draw", () => {
  it.each([
    ["deleted goal", () => erase()],
    ["corrected goal", missInstead],
    ["forgotten goal", () => addLate(1)],
  ])("asks who stays again, by a %s", async (_what, correct) => {
    await won()

    const { status, body } = await correct()

    expect(status).toBe(200)
    expect(matchSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({
      ...{ status: "awaiting_tiebreak", advancingTeamId: null },
      ...{ endedAt: END, canReopen: false },
    })
    expect(await nextMatch()).toMatchObject({
      ...{ step: "tiebreak", lastMatchId: match.id, suggestion: null },
    })
  })

  it.each(["mila", "ana"])("lets %s choose who stays", async (account) => {
    await won()
    await erase()

    expect((await choose(1, account)).body).toMatchObject({
      ...{ status: "finished", advancingTeamId: team(1), endedAt: END },
    })
    expect(await nextMatch()).toMatchObject({
      ...{ step: "ready", waitingTeams: [{ id: team(0) }] },
      suggestion: { reason: "chosen_stays" },
    })
  })

  it("does not go back to the match", async () => {
    await won()
    await erase()
    const before = structuredClone(store.tables)

    expect(await settle({ action: "cancel" })).toEqual({
      status: 409,
      body: {
        code: "match_cannot_reopen",
        message:
          "Essa partida já tinha sido encerrada e não volta. Escolha quem fica.",
      },
    })
    expect(store.tables).toEqual(before)
  })

  it.each([
    ["the choice", () => choose(1)],
    ["another correction", () => addLate(1)],
  ])(
    "keeps what was changed between the matches after %s",
    async (_what, finish) => {
      await won()
      const spare = night.register("Spare", { position: "goalkeeper" })
      night.answered(spare, "confirmed")
      await night.send("mila", "POST", "/goalkeeper-changes", {
        ...{ clientEventId: CHANGE, slot: { side: "a" }, inPlayerId: spare },
        outPlayerId: match.keepers[0],
        nextMatch: { teamAId: team(0), teamBId: team(2) },
      })
      await night.send("mila", "POST", "/substitutions", {
        ...{ outPlayerId: match.player(0), inPlayerId: night.queue()[0] },
        ...{ teamId: team(0), reason: "none" },
      })
      const changed = outsideTheMatch()
      expect(changed.setups[0]?.goalkeepers).toMatchObject([
        { playerId: spare },
        { playerId: match.keepers[1] },
      ])

      await erase()
      expect((await finish()).body.status).toBe("finished")

      expect(outsideTheMatch()).toEqual(changed)
    }
  )

  it("asks also when the third team was formed after the match", async () => {
    await won(2)
    night.enqueue(["Two", "Three"])
    await night.send("mila", "POST", "/teams", {
      ...{ vest: { name: "Azul", hex: "#2F6FD6" }, position: 3 },
      enteringPlayerIds: night.queue(),
    })

    expect((await erase()).body.status).toBe("awaiting_tiebreak")
    await choose(0)

    const { suggestion, waitingTeams } = await nextMatch()
    expect(suggestion?.teamA.id).toBe(team(0))
    expect(suggestion?.teamB.name).toBe("Time Azul")
    expect(waitingTeams).toMatchObject([{ id: team(1) }])
  })

  it("changes nothing but the score once the next match started", async () => {
    await won()
    await start(0, 2)
    const { matches } = structuredClone(store.tables)
    const others = outsideTheMatch()

    const { body } = await erase()

    expect(body).toMatchObject({ status: "finished", score: { a: 0, b: 0 } })
    expect(store.tables.matches).toEqual(matches)
    expect(outsideTheMatch()).toEqual(others)
  })

  it("is told once, and only when it is saved", async () => {
    await won()
    const told = {
      ...{ groupId: "racha", sessionId: TONIGHT, matchId: match.id },
      changes: ["session", "match"],
    }
    const before = structuredClone(store.tables)
    store.published = []

    store.failOn = "askTiebreak"
    expect((await erase()).status).toBe(500)
    expect(store.published).toEqual([])
    expect(store.tables).toEqual(before)

    store.failOn = null
    await erase()
    await erase()
    expect(store.published).toEqual([told])
  })
})

describe("while the choice is awaited again", () => {
  beforeEach(async () => {
    await won()
    await erase()
  })

  it("what is done between two matches waits", async () => {
    const before = structuredClone(store.tables)
    const answers = [
      await start(0, 2),
      await night.send("mila", "POST", "/substitutions", {
        ...{ outPlayerId: match.player(0), inPlayerId: night.queue()[0] },
        ...{ teamId: team(0), reason: "none" },
      }),
      await night.send("mila", "POST", "/goalkeeper-changes", {
        ...{ clientEventId: CHANGE, slot: { side: "a" } },
        ...{ outPlayerId: match.keepers[0], inPlayerId: match.player(2) },
        nextMatch: { teamAId: team(0), teamBId: team(2) },
      }),
    ]
    for (const answer of answers) {
      expect(answer).toMatchObject({
        ...{ status: 409, body: { code: "match_in_progress" } },
      })
    }
    expect(store.tables).toEqual(before)
  })

  it("the goalkeeper is no longer on the field, and may leave", async () => {
    const path = `/attendance/${String(match.keepers[0])}`
    const { status } = await night.send("mila", "PUT", path, {
      status: "declined",
    })
    expect(status).toBe(200)
  })

  it("the match takes no command, and stays as it ended", async () => {
    const before = structuredClone(store.tables)
    const goal = await match.score(match.player(0), NEW)
    const pause = { clientEventId: CHANGE, playedS: 60 }
    for (const answer of [
      goal,
      await match.send("mila", "POST", "/pause", pause),
    ]) {
      expect(answer).toMatchObject({
        ...{ status: 409, body: { code: "match_not_running" } },
      })
    }
    expect((await match.finish()).status).toBe(200)
    expect(store.tables).toEqual(before)
  })
})

it("a choice that a win took away does not come back with another draw", async () => {
  await won()
  await erase()
  await choose(1)

  await addLate(0)
  expect(savedMatch()).toMatchObject({
    ...{ status: "finished", advancingTeamId: null },
  })
  expect((await nextMatch()).suggestion?.reason).toBe("loser_leaves")

  const { body } = await erase(NEW)
  expect(body).toMatchObject({
    ...{ status: "awaiting_tiebreak", advancingTeamId: null },
  })
})

it("a draw that becomes another one keeps the choice", async () => {
  await won()
  await addLate(1)
  await choose(1)
  await match.send("ana", "PATCH", `/events/${GOAL}`, {
    ...{ type: "goal", clientEventId: CHANGE, playerId: match.player(0, 1) },
    ...{ isPenalty: false, assistPlayerId: null },
  })
  expect(savedMatch()).toMatchObject({
    ...{ status: "finished", advancingTeamId: team(1) },
  })
})
