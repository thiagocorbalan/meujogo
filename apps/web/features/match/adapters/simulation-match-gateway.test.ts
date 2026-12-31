import { playedSeconds } from "@meujogo/engines"
import { EXAMPLE_MATCH } from "@meujogo/engines/testing"
import { matchSchema } from "@meujogo/shared"
import { expect, test } from "vitest"
import type { GatewayCommand, SendResult } from "../application/match-gateway"
import { clockOf, remainingAt } from "../application/match-time"
import { exampleMatch, idOf, instant, PLAYERS, second } from "../application/testing/example"
import { createSimulationMatchGateway } from "./simulation-match-gateway"

/** A simulation that starts at second zero, with the two clocks of a device that only the test moves. */
function start() {
  const clock = { runningS: 0, wallS: 0 }
  const gateway = createSimulationMatchGateway({
    teams: exampleMatch().teams,
    durationMin: 10,
    now: () => ({ ms: clock.runningS * 1000, wallMs: second(clock.wallS) }),
    newId: () => idOf(1),
    receive: (match) => ({ ...match, receivedAtMs: clock.runningS * 1000, receivedAtWallMs: 0 }),
  })
  const sendAt = (elapsedS: number, command: GatewayCommand) => {
    Object.assign(clock, { runningS: elapsedS, wallS: elapsedS })
    return gateway.send(command)
  }
  return { clock, gateway, sendAt }
}

const matchOf = (result: SendResult) => {
  if (result.status !== "accepted") throw new Error(result.code)
  if (!result.match) throw new Error("there is no match")
  return result.match
}
const goal = (number: number, playedS: number): GatewayCommand => ({
  type: "goal",
  clientEventId: idOf(number),
  playedS,
  seenPauses: [],
  playerId: PLAYERS.ANA,
  isPenalty: false,
})
const undo = (number: number): GatewayCommand => ({ type: "undo", targetId: idOf(number) })
const finish: GatewayCommand = { type: "finish" }

test("the example of the engines ends with the same score and the same time", async () => {
  const { gateway, sendAt } = start()
  for (const { at, command } of EXAMPLE_MATCH.commands) expect((await sendAt(at, command)).status).toBe("accepted")
  const match = matchOf(await sendAt(710, finish))

  expect(match.score).toEqual(EXAMPLE_MATCH.score)
  // 30 of the 710 seconds were a pause.
  expect(playedSeconds(clockOf(match), second(900))).toBe(680)
  expect(remainingAt(match, { ms: 710_000, wallMs: 710_000 })).toBe(0)
  expect(matchSchema.parse(match)).toMatchObject({ status: "finished", endedAt: instant(710) })
  expect(await gateway.load()).toMatchObject({ score: EXAMPLE_MATCH.score, status: "finished" })
})

test("starts now, without any event, and another one starts from zero", async () => {
  const played = start()
  await played.sendAt(60, goal(2, 60))
  const { gateway } = start()

  expect(matchSchema.parse(gateway.read())).toMatchObject({
    status: "in_progress",
    startedAt: instant(0),
    events: [],
    pauses: [],
    score: { a: 0, b: 0 },
    undoableEventId: null,
  })
})

test("does not find an event that never was, but knows one that was undone", async () => {
  const { sendAt } = start()
  await sendAt(10, goal(2, 10))
  await sendAt(20, undo(2))

  expect(matchOf(await sendAt(21, undo(2))).score).toEqual({ a: 0, b: 0 })
  expect(await sendAt(22, undo(9))).toMatchObject({ status: "rejected", code: "not_found" })
})

test("tells why the engines refuse a command", async () => {
  const { sendAt } = start()
  await sendAt(10, finish)

  expect(await sendAt(11, goal(2, 10))).toMatchObject({ status: "rejected", code: "match_not_running" })
})

test("ends before the time is up, closes the open pause, and does not end again", async () => {
  const { sendAt } = start()
  await sendAt(50, goal(2, 50))
  await sendAt(60, { type: "pause", clientEventId: idOf(5), playedS: 60 })
  const ended = matchOf(await sendAt(90, finish))

  expect(ended).toMatchObject({
    status: "finished",
    endedAt: instant(90),
    lastFinishedAt: instant(90),
    pauses: [{ pausedAt: instant(60), resumedAt: instant(90) }],
    undoableEventId: null,
  })
  expect(playedSeconds(clockOf(ended), second(200))).toBe(60)
  expect(matchOf(await sendAt(95, finish)).endedAt).toBe(instant(90))
})

test("the clock on the wall that is put back does not stop the match", async () => {
  const { clock, sendAt, gateway } = start()
  await sendAt(60, goal(2, 60))
  const later = (runningS: number, command: GatewayCommand) => {
    Object.assign(clock, { runningS, wallS: runningS - 3600 })
    return gateway.send(command)
  }

  expect(matchOf(await later(90, goal(3, 90))).score).toEqual({ a: 2, b: 0 })
  await later(100, { type: "pause", clientEventId: idOf(5), playedS: 100 })
  expect(matchOf(await later(130, { type: "resume", clientEventId: idOf(5), playedS: 100, pausedForS: 30 })).pauses).toMatchObject([
    { pausedAt: instant(100), resumedAt: instant(130) },
  ])
  expect(matchOf(await later(150, finish)).endedAt).toBe(instant(150))
})

test("the clock on the wall that is put ahead does not end the match", () => {
  const { clock, gateway } = start()
  Object.assign(clock, { runningS: 10, wallS: 10_810 })

  expect(gateway.read().serverNow).toBe(instant(10))
})
