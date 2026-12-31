import { beforeEach, describe, expect, test } from "vitest"
import type { MatchIntent } from "./command-of"
import type { GatewayCommand, ReceivedMatch } from "./match-gateway"
import { arrive, Device } from "./testing/device"
import { idOf, PLAYERS } from "./testing/example"

const { ANA, BIA, CAIO } = PLAYERS
const GOAL: MatchIntent = { type: "goal", playerId: ANA, isPenalty: false }
const FIRST_ID = idOf(101)
const undoOf = (targetId: string): MatchIntent => ({ type: "undo", targetId })
const UNDO = undoOf(FIRST_ID)

let device: Device
let elapsed: number

beforeEach(async () => {
  device = new Device()
  elapsed = 60
  await arrive()
})

/** The match once the server took the command. */
function after(command: GatewayCommand, match?: ReceivedMatch): ReceivedMatch {
  elapsed += 1
  return device.matchWith(command, elapsed, match)
}

async function acceptNext(): Promise<void> {
  await arrive()
  device.gateway.accept(after(device.gateway.sent.at(-1)!))
  await arrive()
}

describe("undoing", () => {
  test("a goal that was not answered yet goes after it, and the goal does not come back", async () => {
    device.submit(GOAL)
    device.submit(UNDO)
    expect(device.shown).toMatchObject({ score: { a: 0, b: 0 }, events: [], undoableEventId: null })
    await arrive()
    expect(device.gateway.sent).toHaveLength(1)
    await acceptNext()
    expect(device.gateway.sent[1]).toEqual({ type: "undo", targetId: FIRST_ID })
    expect(device.shown.events).toEqual([])
    await acceptNext()

    expect(device.commands.getPending()).toEqual([])
    expect(device.server.match).toMatchObject({ score: { a: 0, b: 0 }, events: [], voidedEventIds: [FIRST_ID] })
  })

  test("takes the assist that was still waiting along, and all of them go in order", async () => {
    device.submit(GOAL)
    device.submit({ type: "assist", goalEventId: FIRST_ID, assistPlayerId: BIA })
    device.submit(UNDO)
    expect(device.shown.events).toEqual([])
    await acceptNext()
    await acceptNext()
    await acceptNext()

    expect(device.gateway.sent.map(({ type }) => type)).toEqual(["goal", "assist", "undo"])
    expect(device.shown.events).toEqual([])
    expect(device.told.rejections).toEqual([])
  })

  test("falls with the goal that was refused, without a second failure", async () => {
    device.submit(GOAL)
    const { settled } = device.submit(UNDO)
    await arrive()
    device.gateway.answer({ status: "rejected", code: "match_not_running", message: "Essa partida já acabou." })

    expect(await settled).toMatchObject({ isDone: false })
    expect(device.gateway.sent).toHaveLength(1)
    await arrive()
    expect(device.told.rejections).toMatchObject([{ commands: [{ command: { type: "goal" } }] }])
  })

  test("twice undoes only one, even with another of the same person before it", async () => {
    device.submit({ type: "own_goal", playerId: CAIO })
    await acceptNext()
    device.submit(GOAL)
    const undo = undoOf(idOf(102))
    device.submit(undo)

    expect(device.commands.submit(undo)).toEqual({ status: "ignored" })
    expect(device.shown.score).toEqual({ a: 1, b: 0 })
  })

  test("an event that is not the last one any more is refused, and nothing is sent", async () => {
    device.submit(GOAL)
    device.submit({ type: "own_goal", playerId: CAIO })

    expect(device.commands.submit(UNDO)).toMatchObject({ status: "refused" })
    expect(device.told.failures).toMatchObject([{ error: { code: "not_last_event" } }])
  })

  test("what the admin voided meanwhile stays out, before and after the refusal", async () => {
    device.submit(GOAL)
    await acceptNext()
    device.submit(UNDO)
    device.read(after({ type: "undo", targetId: FIRST_ID }))
    expect(device.shown.events).toEqual([])
    await arrive()
    device.gateway.answer({ status: "rejected", code: "not_last_event", message: "Esse não é mais o seu último lance." })
    await arrive()

    expect(device.shown.events).toEqual([])
    expect(device.told.rejections).toMatchObject([{ error: { code: "not_last_event" } }])
  })

  test("right after it the goal can be scored again, and is not taken for a double tap, unlike the others", () => {
    const other: MatchIntent = { type: "own_goal", playerId: CAIO }
    device.submit(other)
    device.submit(GOAL)
    device.submit(undoOf(idOf(102)))
    device.submit(GOAL)

    expect(device.commands.submit(other)).toEqual({ status: "ignored" })
    expect(device.shown.score).toEqual({ a: 2, b: 0 })
  })
})

test("a goal that the server got and then voided does not come back while its own answer is on the way", () => {
  const { command } = device.submit(GOAL)
  device.read(after({ type: "undo", targetId: FIRST_ID }, after(command)))

  expect(device.shown).toMatchObject({ events: [], score: { a: 0, b: 0 }, undoableEventId: null })
})
