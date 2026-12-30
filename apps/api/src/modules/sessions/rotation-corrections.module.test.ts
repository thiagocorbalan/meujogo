import type { NextMatch } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import { NOON, SessionsNight } from "../../testing/sessions-night.js"

let night: SessionsNight
let store: InMemoryAttendance
let teamIds: string[]

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const team = (index: number) => String(teamIds[index])
const members = (index: number) => night.membersOf(team(index))
const savedMatch = () => store.tables.matches.at(-1)

async function send(
  account: string,
  method: string,
  path: string,
  body?: object
) {
  const { status, body: answer } = await night.send(account, method, path, body)
  expect(status).toBe(200)
  return answer
}

const nextMatch = (): Promise<NextMatch> => send("mila", "GET", "/next-match")

/** The first match of the night, between the first two teams. */
async function played(teamCount: number, winner?: number) {
  ;({ teamIds } = night.drawTeams({}, teamCount))
  return night.play(
    [team(0), team(1)],
    winner === undefined ? undefined : team(winner)
  )
}

/** The admin adds a goal that nobody recorded. */
const addGoal = (matchId: string, index: number) =>
  send("ana", "POST", `/matches/${matchId}/events/late`, {
    ...{ clientEventId: night.newId(), playerId: members(index)[0] },
    ...{ assistPlayerId: null, isPenalty: false, isOwnGoal: false },
  })
const settle = (matchId: string, teamId: string) =>
  send("mila", "POST", `/matches/${matchId}/tiebreak`, {
    ...{ action: "advance", teamId },
  })
const chooseQueueTeam = (matchId: string, teamId: string) =>
  send("mila", "PUT", `/matches/${matchId}/queue-team`, {
    ...{ teamId, currentTeamId: null },
  })
const rotate = (matchId: string, leavingPlayerId: string | undefined) =>
  send("ana", "POST", `/matches/${matchId}/rotation`, {
    leavingPlayerIds: [leavingPlayerId],
    enteringPlayerIds: night.queue().slice(0, 1),
  })

describe("a corrected first match among three teams (RN-068, RN-091)", () => {
  it("goes on with the team that had won when the win becomes a draw", async () => {
    const matchId = await played(3, 1)
    await addGoal(matchId, 0)

    expect(await nextMatch()).toMatchObject({
      step: "ready",
      suggestion: { teamA: { id: team(1) }, teamB: { id: team(2) } },
      waitingTeams: [{ id: team(0) }],
    })
  })

  it("no longer waits for the choice when the draw becomes a win", async () => {
    const matchId = await played(3)
    await addGoal(matchId, 1)

    expect(await nextMatch()).toMatchObject({
      step: "ready",
      suggestion: { teamA: { id: team(1) }, reason: "loser_leaves" },
    })
  })

  it("goes on with the winner, and not with who was chosen in the draw", async () => {
    const matchId = await played(3)
    await settle(matchId, team(1))
    await addGoal(matchId, 0)

    expect(await nextMatch()).toMatchObject({
      suggestion: { teamA: { id: team(0) }, reason: "loser_leaves" },
      waitingTeams: [{ id: team(1) }],
    })
  })
})

describe("a corrected match between two teams with a queue (RN-068, RN-095)", () => {
  it("before the rotation, changes the team that receives the queue", async () => {
    const matchId = await played(2, 0)
    await addGoal(matchId, 1)
    expect(await nextMatch()).toMatchObject({ step: "queue_team" })

    await addGoal(matchId, 1)
    expect((await nextMatch()).rotation).toMatchObject({
      ...{ team: { id: team(0) }, canChangeTeam: false },
      canLeave: members(0).map((id) => ({ id })),
    })
  })

  it("asks again for the team when a draw comes back after a win", async () => {
    const matchId = await played(2)
    await chooseQueueTeam(matchId, team(1))

    await addGoal(matchId, 0)
    expect((await nextMatch()).rotation?.team.id).toBe(team(1))
    expect(savedMatch()?.queueTeamId).toBeNull()

    await addGoal(matchId, 1)
    expect(await nextMatch()).toMatchObject({
      ...{ step: "queue_team", rotation: null },
    })
  })

  it("keeps the chosen team while it is still a draw", async () => {
    const matchId = await played(2)
    await addGoal(matchId, 0)
    const { events } = await addGoal(matchId, 1)
    await chooseQueueTeam(matchId, team(1))

    await send("ana", "PATCH", `/matches/${matchId}/events/${events[0].id}`, {
      ...{ type: "goal", clientEventId: night.newId(), isPenalty: false },
      ...{ playerId: members(0)[1], assistPlayerId: null },
    })

    expect((await nextMatch()).rotation?.team.id).toBe(team(1))
  })

  it("after the rotation, changes nobody of place", async () => {
    const matchId = await played(2, 0)
    await rotate(matchId, members(1)[0])
    const { members: placed, answers, moves } = structuredClone(store.tables)

    await addGoal(matchId, 1)
    await addGoal(matchId, 1)

    expect(await nextMatch()).toMatchObject({ step: "ready", rotation: null })
    expect(store.tables).toMatchObject({ members: placed, answers, moves })
  })
})
