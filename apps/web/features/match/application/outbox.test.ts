import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { MatchIntent } from "./command-of"
import { GatewayUnavailable, SignInRequired } from "./match-gateway"
import { arrive, Device } from "./testing/device"
import { PLAYERS } from "./testing/example"

const goalOf = (playerId: string): MatchIntent => ({ type: "goal", playerId, isPenalty: false })
const OFFLINE = new GatewayUnavailable()

let device: Device

beforeEach(async () => {
  vi.useFakeTimers()
  device = new Device()
  await arrive()
})

afterEach(() => {
  vi.useRealTimers()
})

const outbox = ({ commands }: Device = device) => {
  const { unsent, state } = commands.getOutbox()
  return [unsent.length, state]
}

/** Two goals, and the first one did not go. */
async function stopAtTwo() {
  const first = device.submit(goalOf(PLAYERS.ANA))
  const second = device.submit(goalOf(PLAYERS.CAIO))
  await arrive()
  device.gateway.answer(OFFLINE)
  await arrive()
  return { first, second }
}

test("what was never stopped just flows", async () => {
  expect(outbox()).toEqual([0, "flowing"])
  const { command } = device.submit(goalOf(PLAYERS.ANA))
  await arrive()
  expect(outbox()).toEqual([1, "flowing"])
  device.gateway.accept(device.matchWith(command, 61))
  await arrive()

  expect(outbox()).toEqual([0, "flowing"])
})

test("what stopped is held until one goes, whatever is tried or given meanwhile", async () => {
  const { first, second } = await stopAtTwo()
  expect(outbox()).toEqual([2, "held"])
  device.submit(goalOf(PLAYERS.BIA))
  await arrive()
  expect(outbox()).toEqual([3, "held"])
  device.gateway.accept(device.matchWith(first.command, 61))
  await arrive()
  expect(outbox()).toEqual([2, "resumed"])

  device.gateway.answer(OFFLINE)
  await arrive()
  expect(outbox()).toEqual([2, "held"])
  expect(device.commands.getOutbox().unsent[0]?.command).toEqual(second.command)
})

test("whoever knows that the connection is back resumes it, and tells who is listening", async () => {
  await stopAtTwo()
  const seen: unknown[] = []
  device.commands.subscribe(() => seen.push(outbox()))
  device.commands.sendPending()

  expect(seen).toEqual([[2, "resumed"]])
})

test("flows again once nothing is left", async () => {
  const { command } = device.submit(goalOf(PLAYERS.ANA))
  await arrive()
  device.gateway.answer(OFFLINE)
  await arrive()
  const onChange = vi.fn(() => outbox())
  device.commands.subscribe(onChange)
  device.commands.sendPending()
  await arrive()
  device.gateway.accept(device.matchWith(command, 61))
  await arrive()

  expect(onChange).toHaveLastReturnedWith([0, "flowing"])
})

test("what waits for the sign-in does not wait for the connection", async () => {
  device.submit(goalOf(PLAYERS.ANA))
  await arrive()
  device.gateway.answer(new SignInRequired())
  await arrive()

  expect(outbox()).toEqual([1, "signed_out"])
})
