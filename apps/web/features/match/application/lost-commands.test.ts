import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { MatchIntent } from "./command-of"
import { GatewayUnavailable } from "./match-gateway"
import { arrive, Device } from "./testing/device"
import { idOf, PLAYERS } from "./testing/example"

const { ANA, BIA, CAIO } = PLAYERS
const DAY_MS = 24 * 60 * 60 * 1000
const OFFLINE = new GatewayUnavailable()
const goalOf = (playerId: string): MatchIntent => ({ type: "goal", playerId, isPenalty: false })

let device: Device

beforeEach(async () => {
  vi.useFakeTimers()
  device = new Device()
  await arrive()
})

afterEach(() => void vi.useRealTimers())

const told = () => device.told.rejections.map(({ error, commands }) => [error.code, commands.map(({ command }) => command.type)])
/** Three goals, the last one undone, that no try could send. */
async function giveWithoutNetwork() {
  const given = [device.submit(goalOf(ANA)), device.submitLater(goalOf(CAIO)), device.submitLater(goalOf(BIA))]
  device.submitLater({ type: "undo", targetId: idOf(103) })
  await arrive()
  device.gateway.answer(OFFLINE)
  await arrive()
  return given
}
const tryAgain = async () => {
  device.commands.sendPending()
  await arrive()
}
const takenOutOfTheDevice = () => (device.queue.pending = [])

describe("what left the device without getting to the server", () => {
  test.each([
    ["cleaned after 7 days", 8 * DAY_MS],
    ["cleaned by hand", 0],
  ])("%s is told as not sent, once and never as sent", async (_, ageMs) => {
    const [first] = await giveWithoutNetwork()
    device.ms += ageMs
    takenOutOfTheDevice()
    await tryAgain()

    expect(await first?.settled).toMatchObject({ isDone: false, error: { code: "expired" } })
    await tryAgain()
    expect(told()).toEqual([["expired", ["goal", "goal", "goal"]]])
    expect(device.told.emptied).toEqual([{ hasSent: false }])
    expect(device.commands.getOutbox()).toEqual({ unsent: [], state: "flowing" })
    expect(device.shown.score).toEqual({ a: 0, b: 0 })
  })

  test("stays as not sent while the server cannot say whether it has it", async () => {
    await giveWithoutNetwork()
    device.gateway.loaded = OFFLINE
    takenOutOfTheDevice()
    await tryAgain()
    expect(device.commands.getOutbox()).toMatchObject({ unsent: { length: 4 }, state: "held" })
    expect(told()).toEqual([])

    device.gateway.loaded = device.server.match
    await vi.advanceTimersByTimeAsync(60_000)
    expect(told()).toEqual([["expired", ["goal", "goal", "goal"]]])
  })
})

test("what another tab sent is told as sent, even when this one only wakes up days later", async () => {
  const { command } = device.submit(goalOf(ANA))
  await arrive()
  device.gateway.answer(OFFLINE)
  await arrive()
  device.gateway.loaded = device.matchWith(command, 61)
  device.ms += 8 * DAY_MS
  takenOutOfTheDevice()
  await tryAgain()

  expect(told()).toEqual([])
  expect(device.told.emptied).toEqual([{ hasSent: true }])
  expect(device.shown.score).toEqual({ a: 1, b: 0 })
})

test("what turns 7 days old with the match open is told, and does not go", async () => {
  await giveWithoutNetwork()
  device.ms += 8 * DAY_MS
  await tryAgain()

  expect(told()).toEqual([["expired", ["goal", "goal", "goal"]]])
  expect(device.gateway.sent).toHaveLength(1)
  expect(device.queue).toMatchObject({ pending: [], rejected: [] })
})

const EVERY_KIND: readonly MatchIntent[] = [
  { type: "pause" },
  { type: "resume" },
  goalOf(ANA),
  { type: "assist", goalEventId: idOf(103), assistPlayerId: BIA },
  goalOf(CAIO),
  { type: "undo", targetId: idOf(105) },
]

/** What is about a goal, or a pause, that was lost too goes without a word. */
test.each([
  [1, ["resume", "goal", "goal"]],
  [2, ["goal", "goal"]],
  [3, ["assist", "goal"]],
  [4, ["goal"]],
  [5, ["undo"]],
  [6, []],
])("of what left the device, with the first %i sent by another tab, tells %j", async (sentCount, lost) => {
  const given = EVERY_KIND.map((intent) => device.submitLater(intent).command)
  await arrive()
  device.gateway.answer(OFFLINE)
  await arrive()
  device.gateway.loaded = given.slice(0, sentCount).reduce((match, command, at) => device.matchWith(command, 70 + at, match), device.server.match)
  takenOutOfTheDevice()
  await tryAgain()

  expect(told()).toEqual(lost.length > 0 ? [["expired", lost]] : [])
})
