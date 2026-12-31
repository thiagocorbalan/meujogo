import { matchSchema, nextMatchSchema, sessionSchema } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RunningMatch, at, eventIdOf } from "../../testing/running-match.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  TONIGHT,
  UNKNOWN_ID,
} from "../../testing/sessions-night.js"

const [CHANGE, SECOND, GOAL] = [eventIdOf(1), eventIdOf(2), eventIdOf(3)]

let night: SessionsNight
let match: RunningMatch
/** In the goals of the first match. */
let keeper: string
let rival: string
/** Free to take a goal. */
let spare: string
let queued: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  match = await RunningMatch.start(night)
  ;[keeper = "", rival = ""] = match.keepers
  spare = night.register("Spare", { position: "goalkeeper" })
  night.answered(spare, "confirmed")
  queued = String(night.queue()[0])
  vi.setSystemTime(at(60))
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const team = (index: number) => String(match.teamIds[index])
const savedGoals = () => night.store.tables.setups[0]?.goalkeepers
/** Who is there now: the one in the goal, and how many in the line. */
const sideA = () => {
  const open = night.store.tables.participations.filter(
    ({ teamId, leftAtS }) => teamId === team(0) && leftAtS === null
  )
  const goal = open.filter(({ role }) => role === "goalkeeper")
  return {
    goal: goal.map(({ playerId }) => playerId),
    line: open.filter(({ role }) => role === "outfield").length,
  }
}
const winning = async () => {
  await match.score(match.player(0, 0), GOAL)
  expect((await match.finish()).body.status).toBe("finished")
}

describe("changing the goalkeeper in the match (RN-082)", () => {
  it("records who leaves, who comes in, the goal and the minute", async () => {
    const { status, body } = await match.changeGoalkeeper(spare, CHANGE, {
      outPlayerId: keeper,
    })

    expect(status).toBe(200)
    expect(sessionSchema.parse(body)).toEqual(body)
    expect(sideA()).toEqual({ goal: [spare], line: 3 })
    const read = matchSchema.parse((await match.read("mila")).body)
    expect(read.events).toEqual([
      {
        ...{ id: CHANGE, type: "goalkeeper_change", minuteS: 60 },
        ...{ teamId: team(0), playerId: spare, relatedPlayerId: keeper },
        ...{ slot: { side: "a" }, replacementPlayerId: null },
        ...{ isBetweenMatches: false, recordedByMe: true },
      },
    ])
    expect(read.undoableEventId).toBe(CHANGE)
    await winning()
    expect(savedGoals()).toMatchObject([
      { slot: { side: "a" }, playerId: spare },
      { slot: { side: "b" }, playerId: rival },
    ])
  })

  it("keeps each stay of who goes to the goal and back, and undoes the last one", async () => {
    const [ana, bia] = [match.player(0, 0), match.player(0, 1)]
    const staysOfAna = () =>
      night.store.tables.participations
        .filter(({ playerId }) => playerId === ana)
        .map(({ role, leftAtS }) => [role, leftAtS])
    await match.changeGoalkeeper(ana, CHANGE, { outPlayerId: keeper })
    const back = { outPlayerId: ana, replacementPlayerId: ana }
    await match.changeGoalkeeper(bia, SECOND, back)
    expect(staysOfAna()).toEqual([
      ["outfield", 60],
      ["goalkeeper", 60],
      ["outfield", null],
    ])

    expect((await match.undo(SECOND)).status).toBe(200)
    expect(staysOfAna()).toEqual([
      ["outfield", 60],
      ["goalkeeper", null],
    ])
  })

  it("sends who was improvised back to the line only while it has a place", async () => {
    const ana = match.player(0, 0)
    await match.changeGoalkeeper(ana, CHANGE, { outPlayerId: keeper })
    expect(sideA()).toEqual({ goal: [ana], line: 2 })
    const back = { outPlayerId: ana, replacementPlayerId: ana }
    const { config } = night.store.tables.sessions[0] ?? {}
    night.turnInto("in_progress", { fieldPlayersPerTeam: 2 })
    await expect(
      match.changeGoalkeeper(spare, SECOND, back)
    ).resolves.toMatchObject({
      ...{ status: 409, body: { code: "player_not_available" } },
    })
    night.turnInto("in_progress", config)
    expect((await match.changeGoalkeeper(spare, SECOND, back)).status).toBe(200)
    expect(sideA()).toEqual({ goal: [spare], line: 3 })
  })

  it("changes the match and nothing of the session, also when undone", async () => {
    const { answers, members, setups } = structuredClone(night.store.tables)
    const improvised = match.player(2, 0)
    const out = { outPlayerId: keeper }
    const { status } = await match.changeGoalkeeper(improvised, CHANGE, out)
    expect(status).toBe(200)
    expect(sideA()).toEqual({ goal: [improvised], line: 3 })
    expect(night.store.tables).toMatchObject({ answers, members, setups })
    await match.undo(CHANGE)
    expect(sideA()).toEqual({ goal: [keeper], line: 3 })
  })

  it.each([
    ["the goal has somebody else", {}, 409, "second_goalkeeper"],
    [
      "the goal is not of this match",
      { slot: { teamId: UNKNOWN_ID } },
      ...([400, "validation_failed"] as const),
    ],
    [
      "the match is another one",
      { match: { id: UNKNOWN_ID, playedS: 60, seenPauses: [] } },
      ...([404, "not_found"] as const),
    ],
  ])("is refused when %s", async (_what, change, status, code) => {
    const before = structuredClone(night.store.tables)
    await expect(
      match.changeGoalkeeper(spare, CHANGE, change)
    ).resolves.toMatchObject({ status, body: { code } })
    expect(night.store.tables).toEqual(before)
  })
})

it("gives the goal of who was improvised back, once the match ends", async () => {
  await match.changeGoalkeeper(match.player(0, 0), SECOND, {
    outPlayerId: keeper,
  })
  await winning()
  expect(savedGoals()).toMatchObject([
    { slot: { side: "a" }, playerId: keeper },
    { slot: { side: "b" }, playerId: rival },
  ])
})

describe("the goalkeeper of a team that waits", () => {
  it("does not go to another goal (per_team)", async () => {
    const other = night.register("Of the third", { position: "goalkeeper" })
    night.answered(other, "confirmed")
    night.turnInto("in_progress", { goalkeeperMode: "per_team" })
    night.store.tables.setups = night.store.tables.setups.map((setup) => ({
      ...setup,
      goalkeepers: [
        { slot: { teamId: team(0) }, playerId: keeper },
        { slot: { teamId: team(1) }, playerId: rival },
        { slot: { teamId: team(2) }, playerId: other },
      ],
    }))
    const slot = { teamId: team(0) }

    const read = await match.read()
    expect(read.body.reservedGoalkeeperIds).toEqual([other])
    await expect(
      match.changeGoalkeeper(other, CHANGE, { slot, outPlayerId: keeper })
    ).resolves.toMatchObject({
      ...{ status: 409, body: { code: "player_not_available" } },
    })
    const free = { slot, outPlayerId: keeper }
    expect((await match.changeGoalkeeper(spare, SECOND, free)).status).toBe(200)

    await winning()
    expect(savedGoals()).toMatchObject([
      { slot: { teamId: team(2) }, playerId: other },
      { slot: { teamId: team(0) }, playerId: spare },
      { slot: { teamId: team(1) }, playerId: rival },
    ])
  })
})

describe("changing the goalkeeper between two matches (RN-082)", () => {
  /** Of the winner against the team that waited. */
  const pair = () => ({ teamAId: team(0), teamBId: team(2) })
  const change = (extra: object = {}, account = "mila", where = {}) =>
    night.send(
      account,
      "POST",
      "/goalkeeper-changes",
      {
        ...{ clientEventId: CHANGE, slot: { side: "a" }, inPlayerId: spare },
        ...{ outPlayerId: keeper, nextMatch: pair(), ...extra },
      },
      where
    )
  const chosen = async () =>
    nextMatchSchema.parse(
      (
        await night.send(
          "pedro",
          "GET",
          `/next-match?${String(new URLSearchParams(pair()))}`
        )
      ).body
    ).goals

  beforeEach(winning)

  it("stays in the last match without a minute, and serves the next one", async () => {
    const before = (await match.read("mila")).body

    const { status, body } = await change()

    expect(status).toBe(200)
    expect(sessionSchema.parse(body)).toEqual(body)
    expect((await chosen())?.goalkeepers).toMatchObject([
      { slot: { side: "a" }, player: { id: spare } },
      { slot: { side: "b" }, player: { id: rival } },
    ])
    const after = (await match.read("mila")).body
    expect(after.events.at(-1)).toMatchObject({
      ...{ id: CHANGE, minuteS: null, isBetweenMatches: true },
      ...{ teamId: team(0), playerId: spare, relatedPlayerId: keeper },
    })
    expect(after).toMatchObject({
      ...{ score: before.score, teams: before.teams, status: before.status },
      ...{ participations: before.participations, undoableEventId: null },
    })

    const next = await night.send("mila", "POST", "/matches", pair())
    const inGoal = next.body.teams.a.players[0]
    expect(inGoal).toMatchObject({ id: spare, role: "goalkeeper" })
  })

  it("repeated records nothing else, also after another change", async () => {
    await change()
    await change({
      ...{ clientEventId: SECOND, outPlayerId: spare, inPlayerId: keeper },
    })
    const before = structuredClone(night.store.tables)
    expect((await change()).status).toBe(200)
    expect(night.store.tables).toEqual(before)
  })

  it("improvised serves only for the next match", async () => {
    const hurt = { outPlayerId: keeper, inPlayerId: undefined, teamId: null }
    await night.send("mila", "POST", "/substitutions", {
      ...{ ...hurt, reason: "injury" },
    })
    const goals = await chosen()
    expect(goals?.missingGoalkeepers).toMatchObject([{ slot: { side: "a" } }])
    expect(goals?.availableGoalkeepers).toMatchObject([{ id: spare }])

    const [ana = ""] = night.membersOf(team(0))
    const improvised = { outPlayerId: undefined, inPlayerId: ana }
    await expect(change(improvised)).resolves.toMatchObject({
      status: 400,
      body: {
        details: {
          fields: {
            replacementPlayerId: ["Escolha quem entra na linha no lugar dele."],
          },
        },
      },
    })
    const replaced = { ...improvised, replacementPlayerId: queued }
    expect((await change(replaced)).status).toBe(200)

    const next = await night.send("mila", "POST", "/matches", pair())
    expect(next.body.teams.a.players[0]).toMatchObject({ id: ana })
    expect(next.body.teams.a.players).toHaveLength(4)
    const url = `/matches/${next.body.id}/finish`
    await night.send("ana", "POST", url)
    expect(savedGoals()).toEqual([expect.objectContaining({ playerId: rival })])
  })

  it("gives the goal back to who was there and is still here, once the next match ends", async () => {
    const [ana = ""] = night.membersOf(team(0))
    await change({ inPlayerId: ana, replacementPlayerId: queued })
    const next = await night.send("mila", "POST", "/matches", pair())
    expect(next.body.teams.a.players[0]).toMatchObject({ id: ana })
    await night.send("ana", "POST", `/matches/${next.body.id}/finish`)
    expect(savedGoals()).toMatchObject([
      { slot: { side: "a" }, playerId: keeper },
      { slot: { side: "b" }, playerId: rival },
    ])
  })

  it("tells who serves in each goal of the pair that was asked for", async () => {
    const asking = async (teamBId: string) =>
      night.send(
        "pedro",
        "GET",
        `/next-match?teamAId=${team(0)}&teamBId=${teamBId}`
      )
    expect((await asking(UNKNOWN_ID)).status).toBe(400)
    const { body } = await asking(team(1))
    expect(body.goals.goalkeepers).toHaveLength(2)

    await night.send("mila", "POST", "/matches", pair())
    expect((await asking(team(1))).body.goals).toBeNull()
  })

  it("who leaves the goal does not go to the line: there is none yet", async () => {
    const [ana = ""] = night.membersOf(team(0))
    await expect(
      change({ inPlayerId: ana, replacementPlayerId: keeper })
    ).resolves.toMatchObject({
      ...{ status: 409, body: { code: "player_not_available" } },
    })
  })

  it("is refused for a team that is gone, with a match played, or out of the session", async () => {
    await expect(
      change({ nextMatch: { teamAId: team(0), teamBId: UNKNOWN_ID } })
    ).resolves.toMatchObject({
      ...{
        status: 400,
        body: { details: { fields: { teamBId: [expect.any(String)] } } },
      },
    })
    await night.send("mila", "POST", "/matches", pair())
    await expect(change()).resolves.toMatchObject({
      ...{ status: 409, body: { code: "match_in_progress" } },
    })
    night.turnInto("closed")
    await expect(change()).resolves.toMatchObject({
      ...{ status: 409, body: { code: "invalid_transition" } },
    })
  })

  it.each([
    ["between matches", () => change],
    [
      "in the match",
      () =>
        (extra: object, account: string, where: object = {}) =>
          change(
            {
              nextMatch: undefined,
              match: { id: match.id, playedS: 60, seenPauses: [] },
              ...extra,
            },
            account,
            where
          ),
    ],
  ])("is only for who operates the session (%s)", async (_when, route) => {
    const send = route()
    night.schedule(ANOTHER_SESSION, { groupId: "other", status: "in_progress" })
    const before = structuredClone(night.store.tables)
    for (const [account, status] of [
      ["", 401],
      ["stranger", 404],
      ["pedro", 403],
      ["visitor", 403],
    ] as const) {
      expect((await send({}, account)).status).toBe(status)
    }
    for (const where of [
      { slug: "other" },
      { slug: "racha", sessionId: ANOTHER_SESSION },
    ]) {
      expect((await send({}, "ana", where)).status).toBe(404)
    }
    expect(night.store.tables).toEqual(before)
  })

  it("the last match is still corrected as before", async () => {
    await change()
    const goal = {
      ...{ type: "goal", clientEventId: SECOND, playerId: match.player(0, 1) },
      ...{ isPenalty: false, assistPlayerId: null },
    }
    const corrected = await match.send("ana", "PATCH", `/events/${GOAL}`, goal)
    expect(corrected.body).toMatchObject({
      ...{ status: "finished", score: { a: 1, b: 0 } },
      events: [{ id: CHANGE }, { id: SECOND }],
    })
    const erased = await match.send("ana", "DELETE", `/events/${CHANGE}`)
    expect(erased.status).toBe(400)
    expect(night.store.tables.setups[0]?.sessionId).toBe(TONIGHT)
  })
})
