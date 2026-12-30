import type { NextMatch } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NOON, SessionsNight } from "../../testing/sessions-night.js"

let night: SessionsNight
let teamIds: string[]

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const team = (index: number) => String(teamIds[index])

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

/** The admin adds a goal that nobody recorded. */
const addGoal = (matchId: string, index: number) =>
  send("ana", "POST", `/matches/${matchId}/events/late`, {
    clientEventId: night.newId(),
    playerId: night.membersOf(team(index))[0],
    ...{ assistPlayerId: null, isPenalty: false, isOwnGoal: false },
  })
const chooseQueueTeam = (matchId: string, teamId: string) =>
  send("mila", "PUT", `/matches/${matchId}/queue-team`, {
    teamId,
    currentTeamId: null,
  })

describe("a corrected match between two teams with a queue (RN-068, RN-095)", () => {
  it("asks again for the team when a draw comes back after a win", async () => {
    ;({ teamIds } = night.drawTeams({}, 2))
    const matchId = await night.play(teamIds)
    await chooseQueueTeam(matchId, team(1))

    await addGoal(matchId, 0)
    expect((await nextMatch()).rotation?.team.id).toBe(team(1))

    await addGoal(matchId, 1)
    expect(await nextMatch()).toMatchObject({
      step: "queue_team",
      rotation: null,
    })
  })
})
