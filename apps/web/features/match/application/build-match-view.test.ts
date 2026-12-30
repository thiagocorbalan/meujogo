import { EXAMPLE_MATCH } from "@meujogo/engines/testing"
import { describe, expect, test } from "vitest"
import { buildMatchView, isInMatch, type PendingCommand } from "./build-match-view"
import type { GatewayCommand } from "./match-gateway"
import { exampleMatch, idOf, instant, PLAYERS, second } from "./testing/example"

const EXAMPLE: PendingCommand[] = EXAMPLE_MATCH.commands.map(({ at, command }) => ({
  command: command as GatewayCommand,
  givenAtMs: second(at),
}))
const serverWith = (fields = {}) => ({ match: exampleMatch(fields), assistsEnabled: true })
const pendingAt = (elapsed: number, command: GatewayCommand): PendingCommand => ({ command, givenAtMs: second(elapsed) })
const goalOf = (playerId: string, playedS = 60) =>
  ({ type: "goal", clientEventId: idOf(50), playedS, seenPauses: [], playerId, isPenalty: false }) as const

describe("the example that the API also runs", () => {
  test("ends with the same score", () => {
    expect(buildMatchView(serverWith(), EXAMPLE).score).toEqual(EXAMPLE_MATCH.score)
  })

  test("whatever the server already has, when every command is still waiting for its answer", () => {
    const scores = EXAMPLE.map((_, count) => {
      const match = buildMatchView(serverWith(), EXAMPLE.slice(0, count))
      return buildMatchView({ match, assistsEnabled: true }, EXAMPLE).score
    })

    expect(scores).toEqual(EXAMPLE.map(() => EXAMPLE_MATCH.score))
  })
})

test("without anything waiting, is the match of the server", () => {
  const server = serverWith()

  expect(buildMatchView(server, [])).toBe(server.match)
})

test("tells an event of this device from the ones of the others", () => {
  const event = { id: idOf(9), minuteS: 30, teamId: EXAMPLE_MATCH.teams.teamBId, playerId: PLAYERS.CAIO }
  const server = serverWith({
    events: [{ ...event, type: "own_goal", relatedPlayerId: null, recordedByMe: false }],
    score: { a: 1, b: 0 },
  })
  const { events, score } = buildMatchView(server, [pendingAt(60, goalOf(PLAYERS.ANA))])

  expect(events.map(({ id, recordedByMe }) => [id, recordedByMe])).toEqual([
    [idOf(9), false],
    [idOf(50), true],
  ])
  expect(score).toEqual({ a: 2, b: 0 })
})

test("shows a pause at the second that it was given", () => {
  const { pauses } = buildMatchView(serverWith(), [
    pendingAt(90, { type: "pause", clientEventId: idOf(7), playedS: 90 }),
  ])

  expect(pauses).toEqual([{ clientEventId: idOf(7), pausedAt: instant(90), resumedAt: null }])
})

test("leaves out what does not hold any more, and keeps the rest", () => {
  const ended = serverWith({ endedAt: instant(30), serverNow: instant(40) })
  expect(buildMatchView(ended, [pendingAt(60, goalOf(PLAYERS.ANA))]).score).toEqual({ a: 0, b: 0 })

  const assistOfNothing = { type: "assist", goalEventId: idOf(99), assistPlayerId: PLAYERS.BIA } as const
  const view = buildMatchView(serverWith(), [pendingAt(60, assistOfNothing), pendingAt(61, goalOf(PLAYERS.ANA))])
  expect(view.score).toEqual({ a: 1, b: 0 })
})

test("knows when the server already has a command", () => {
  const goal = pendingAt(60, goalOf(PLAYERS.ANA))
  const match = buildMatchView(serverWith(), [goal])

  expect(isInMatch(serverWith(), goal)).toBe(false)
  expect(isInMatch({ match, assistsEnabled: true }, goal)).toBe(true)
})
