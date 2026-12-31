import { playedSeconds } from "@meujogo/engines"
import { EXAMPLE_MATCH } from "@meujogo/engines/testing"
import { matchSchema } from "@meujogo/shared"
import { expect, test } from "vitest"
import type { GatewayCommand, SendResult } from "../application/match-gateway"
import { clockOf, remainingAt } from "../application/match-time"
import { exampleMatch, idOf, instant, PLAYERS, second } from "../application/testing/example"
import { createSimulationMatchGateway } from "./simulation-match-gateway"

/** A simulation that starts at second zero, with a clock that only the test moves. */
function start({ assistsEnabled = true } = {}) {
  const clock = { elapsedS: 0 }
  const gateway = createSimulationMatchGateway({
    teams: exampleMatch().teams,
    durationMin: 10,
    assistsEnabled,
    now: () => second(clock.elapsedS),
    newId: () => idOf(1),
    receive: (match) => ({ ...match, receivedAtMs: clock.elapsedS * 1000, receivedAtWallMs: 0 }),
  })
  const sendAt = (elapsedS: number, command: GatewayCommand) => {
    clock.elapsedS = elapsedS
    return gateway.send(command)
  }
  return { clock, gateway, sendAt }
}

const matchOf = (result: SendResult) => {
  if (result.status !== "accepted") throw new Error(result.code)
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
  expect(remainingAt(match, 710_000)).toBe(0)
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

test("undoes only the last event, once, and none before the next one is recorded", async () => {
  const { sendAt } = start()
  await sendAt(10, goal(2, 10))
  expect(matchOf(await sendAt(20, goal(3, 20))).undoableEventId).toBe(idOf(3))

  expect(await sendAt(21, undo(2))).toMatchObject({ status: "rejected", code: "not_last_event" })
  expect(matchOf(await sendAt(22, undo(3)))).toMatchObject({
    score: { a: 1, b: 0 },
    voidedEventIds: [idOf(3)],
    undoableEventId: null,
  })
  expect(matchOf(await sendAt(23, undo(3))).score).toEqual({ a: 1, b: 0 })
  expect(await sendAt(24, undo(2))).toMatchObject({ status: "rejected", code: "not_last_event" })
  // One that was undone does not come back when it is sent again.
  expect(matchOf(await sendAt(25, goal(3, 20))).score).toEqual({ a: 1, b: 0 })
})

test("completes an empty assist, also after the end, and never changes one", async () => {
  const { sendAt } = start()
  const assist = (assistPlayerId: string): GatewayCommand => ({ type: "assist", goalEventId: idOf(2), assistPlayerId })
  await sendAt(10, goal(2, 10))
  await sendAt(20, finish)

  expect(matchOf(await sendAt(30, assist(PLAYERS.BIA))).events).toMatchObject([{ relatedPlayerId: PLAYERS.BIA }])
  expect(await sendAt(31, assist(PLAYERS.KEEPER_A))).toMatchObject({ status: "rejected", code: "assist_already_set" })
})

test("takes no assist when the group does not record them", async () => {
  const { sendAt } = start({ assistsEnabled: false })
  await sendAt(10, goal(2, 10))
  const result = await sendAt(11, { type: "assist", goalEventId: idOf(2), assistPlayerId: PLAYERS.BIA })

  expect(result).toMatchObject({ status: "rejected", code: "assist_not_allowed" })
})

test.each([undo(9), { type: "assist", goalEventId: idOf(9), assistPlayerId: PLAYERS.BIA } as const])(
  "does not find the event of the $type",
  async (command) => {
    expect(await start().sendAt(10, command)).toMatchObject({ status: "rejected", code: "not_found" })
  }
)

test("ends before the time is up, closes the open pause and takes nothing else", async () => {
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
  expect(await sendAt(96, goal(3, 60))).toMatchObject({ status: "rejected", code: "match_not_running" })
  expect(await sendAt(97, undo(2))).toMatchObject({ status: "rejected", code: "not_last_event" })
})

test("a clock that goes back does not make the match any older", async () => {
  const { clock, gateway, sendAt } = start()
  await sendAt(60, goal(2, 60))
  clock.elapsedS = 30

  expect(gateway.read().serverNow).toBe(instant(60))
  expect(matchOf(await gateway.send(finish)).endedAt).toBe(instant(60))
})
