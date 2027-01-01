import { EXAMPLE_MATCH } from "@meujogo/engines/testing"
import { applyMatchCommand, scoreOf } from "@meujogo/engines"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { MatchIntent } from "./command-of"
import { AnswerLost, GatewayUnavailable, SignInRequired, type SendResult } from "./match-gateway"
import { stateOf, withState } from "./match-state"
import { arrive, Device } from "./testing/device"
import { exampleMatch, idOf, instant, PLAYERS, second } from "./testing/example"
import { FakeQueue } from "./testing/fake-queue"

const { ANA, BIA, CAIO } = PLAYERS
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

const pass = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms)
  await arrive()
}
/** The match opened again on the same device, some time later. */
const reopen = ({ queue }: Device, firstId = 201) => new Device({ queue, firstId })

describe("a command that did not get there", () => {
  test.each([
    ["there is no network", OFFLINE],
    ["its answer was lost", new AnswerLost()],
  ])("because %s, stays on the score and goes again as it was", async (_, error) => {
    const { command } = device.submit(goalOf(ANA))
    const next = device.submit(goalOf(CAIO))
    await arrive()
    device.gateway.answer(error)
    await arrive()
    expect(device.shown.score).toEqual({ a: 1, b: 1 })
    expect(device.told.stops).toMatchObject([
      { error, pending: [{ command }, { command: next.command }], isRepeated: false },
    ])

    device.ms += 90_000
    await pass(2_000)
    device.gateway.accept(device.matchWith(command, 151))
    await arrive()

    expect(device.gateway.sent).toEqual([command, command, next.command])
  })

  test("is tried after 2 s, then twice as long each time, and never more than 60 s", async () => {
    device.submit(goalOf(ANA))
    await arrive()
    const waits: number[] = []
    for (let tries = 1; tries <= 8; tries += 1) {
      device.gateway.answer(OFFLINE)
      await arrive()
      let waited = 0
      while (device.gateway.sent.length === tries) {
        await pass(1_000)
        waited += 1
      }
      waits.push(waited)
    }

    expect(waits).toEqual([2, 4, 8, 16, 32, 60, 60, 60])
    expect(device.told.stops.map(({ isRepeated }) => isRepeated)).toEqual([false, ...Array<boolean>(7).fill(true)])
  })

  test.each<[string, SendResult]>([
    ["took", { status: "accepted", match: null }],
    ["refused", { status: "rejected", code: "place_taken", message: "" }],
  ])("is tried after 2 s again once the server %s the one before it", async (_, answer) => {
    device.submit(goalOf(ANA))
    device.submit(goalOf(CAIO))
    await arrive()
    for (const wait of [2_000, 4_000]) {
      device.gateway.answer(OFFLINE)
      await pass(wait)
    }
    device.gateway.answer(answer)
    await arrive()
    device.gateway.answer(OFFLINE)
    await pass(2_000)

    expect(device.gateway.sent.map((command) => "playerId" in command && command.playerId)).toEqual([ANA, ANA, ANA, CAIO, CAIO])
  })

  test.each([
    ["another command", () => void device.submit(goalOf(CAIO))],
    ["whoever knows that the connection is back", () => device.commands.sendPending()],
  ])("does not wait when there is %s", async (_, ask) => {
    const { command } = device.submit(goalOf(ANA))
    await arrive()
    device.gateway.answer(OFFLINE)
    await arrive()
    ask()
    await arrive()

    expect(device.gateway.sent).toEqual([command, command])
  })

  test("is told as sent once nothing is left, and only then", async () => {
    const { command } = device.submit(goalOf(ANA))
    await arrive()
    device.gateway.answer(OFFLINE)
    await arrive()
    expect(device.told.emptied).toEqual([])
    await pass(2_000)
    device.gateway.accept(device.matchWith(command, 61))
    await arrive()

    expect(device.told.emptied).toEqual([{ hasSent: true }])
  })

  test("is told as over, and not as sent, when nothing of what was waiting went in", async () => {
    device.submit(goalOf(ANA))
    await arrive()
    device.gateway.answer(OFFLINE)
    await pass(2_000)
    device.gateway.answer({ status: "rejected", code: "match_not_running", message: "" })
    await arrive()

    expect(device.told.emptied).toEqual([{ hasSent: false }])
  })

  test("is told as sent when only the last one of them did not go in", async () => {
    const { command } = device.submit(goalOf(ANA))
    device.submit(goalOf(CAIO))
    await arrive()
    device.gateway.answer(OFFLINE)
    await pass(2_000)
    device.gateway.accept(device.matchWith(command, 61))
    await arrive()
    device.gateway.answer(OFFLINE)
    await pass(4_000)
    device.gateway.answer({ status: "rejected", code: "match_not_running", message: "" })
    await arrive()

    expect(device.told.emptied).toEqual([{ hasSent: true }])
  })

  test("goes from the match opened again with the id, the second and the pauses of its tap", async () => {
    device.submit({ type: "pause" })
    device.ms += 30_000
    device.submit(goalOf(ANA))
    await arrive()
    device.gateway.answer(OFFLINE)
    await arrive()

    const reopened = reopen(device)
    reopened.ms = 5
    reopened.server = { ...reopened.server, match: exampleMatch({ serverNow: instant(4000), receivedAtMs: 0, receivedAtWallMs: 0 }) }
    reopened.commands.sendPending()
    await arrive()
    expect(reopened.shown.score).toEqual({ a: 1, b: 0 })
    reopened.gateway.accept(reopened.matchWith(reopened.gateway.sent[0]!, 4001))
    await arrive()

    expect(reopened.gateway.sent).toEqual([
      { type: "pause", clientEventId: idOf(101), playedS: 60 },
      { type: "goal", playerId: ANA, isPenalty: false, clientEventId: idOf(102), playedS: 60, seenPauses: [idOf(101)] },
    ])
  })
})

describe("the account that signs", () => {
  test("is asked for even when it was already told that there was no connection", async () => {
    device.submit(goalOf(ANA))
    await arrive()
    device.gateway.answer(OFFLINE)
    await pass(2_000)
    device.gateway.answer(new SignInRequired())
    await arrive()

    expect(device.told.stops.map(({ isRepeated }) => isRepeated)).toEqual([false, false])
  })

  test.each([
    ["the session is over", new SignInRequired()],
    ["another account signed in", new SignInRequired(new Error("another"))],
  ])("when %s, waits for the same one without trying by itself", async (_, error) => {
    const { command } = device.submit(goalOf(ANA))
    await arrive()
    device.gateway.answer(error)
    await pass(600_000)
    expect(device.gateway.sent).toHaveLength(1)
    expect(device.told.stops).toMatchObject([{ error }])

    device.commands.sendPending()
    await arrive()
    expect(device.gateway.sent).toEqual([command, command])
  })

  test("sends nothing while it is another one, and everything once it is back", async () => {
    device.isSignedIn = false
    device.submit(goalOf(ANA))
    await pass(600_000)
    expect(device.gateway.sent).toEqual([])
    expect(device.queue.pending).toHaveLength(1)

    const back = reopen(device)
    back.commands.sendPending()
    await arrive()
    expect(back.gateway.sent).toMatchObject([{ clientEventId: idOf(101) }])
  })
})

describe("what the device keeps", () => {
  test("nothing is sent until the device finished writing it, so a tab closed halfway sends nothing", async () => {
    vi.spyOn(device.queue, "append").mockReturnValue(new Promise(() => {}))
    device.submit(goalOf(ANA))
    await pass(60_000)
    expect(device.shown.score).toEqual({ a: 1, b: 0 })
    expect(device.gateway.sent).toEqual([])

    const reopened = reopen(device)
    reopened.commands.sendPending()
    await arrive()
    expect(reopened.shown.score).toEqual({ a: 0, b: 0 })
    expect(reopened.gateway.sent).toEqual([])
  })

  test("what it could not write leaves the score with what was given about it, is told once and is not sent", async () => {
    vi.spyOn(device.queue, "append").mockRejectedValueOnce(new Error("no space"))
    const { command, settled } = device.submit(goalOf(ANA))
    device.submit({ type: "assist", goalEventId: idOf(101), assistPlayerId: BIA })
    const other = device.submit(goalOf(CAIO))
    expect(await settled).toMatchObject({ isDone: false })
    await arrive()

    expect(device.shown.score).toEqual({ a: 0, b: 1 })
    expect(device.told).toMatchObject({ notKept: [{ command }], rejections: [] })
    expect(device.gateway.sent).toEqual([other.command])
  })

  describe("when the answer gets here and the device cannot take the command out", () => {
    async function answerWithBrokenQueue() {
      device.queue.failing.add("settle")
      const { command, settled } = device.submit(goalOf(ANA))
      await arrive()
      device.gateway.accept(device.matchWith(command, 61))
      expect(await settled).toMatchObject({ isDone: true })
      await arrive()
      return command
    }

    test("it counts once, does not go again and does not hold the next one", async () => {
      await answerWithBrokenQueue()
      const next = device.submit(goalOf(CAIO))
      await arrive()
      expect(device.shown.score).toEqual({ a: 1, b: 1 })
      expect(device.gateway.sent.slice(1)).toEqual([next.command])

      device.queue.failing.clear()
      device.gateway.accept(device.matchWith(next.command, 62))
      await arrive()
      device.commands.sendPending()
      await arrive()
      expect(device.queue.pending).toEqual([])
      expect(device.gateway.sent).toHaveLength(2)
    })

    test("it is taken out later by itself, with the same waits, and nothing is sent or told", async () => {
      const settle = vi.spyOn(device.queue, "settle")
      await answerWithBrokenQueue()
      expect(settle).toHaveBeenCalledTimes(1)
      await pass(2_000)
      expect(settle).toHaveBeenCalledTimes(2)
      await pass(3_000)
      expect(settle).toHaveBeenCalledTimes(2)
      device.queue.failing.clear()
      await pass(1_000)

      expect(device.queue.pending).toEqual([])
      expect(device.gateway.sent).toHaveLength(1)
      expect(device.told).toMatchObject({ stops: [], emptied: [], rejections: [] })
      await pass(600_000)
      expect(settle).toHaveBeenCalledTimes(3)
    })

    test("the match opened again sends it with the same id, and it still counts once", async () => {
      const command = await answerWithBrokenQueue()
      device.queue.failing.clear()
      const reopened = reopen(device)
      reopened.read(device.server.match)
      reopened.commands.sendPending()
      await arrive()
      expect(reopened.gateway.sent).toEqual([command])
      expect(reopened.shown.score).toEqual({ a: 1, b: 0 })
      reopened.gateway.accept({ ...device.server.match, serverNow: instant(70) })
      await arrive()

      expect(reopened.shown.score).toEqual({ a: 1, b: 0 })
      expect(reopened.queue.pending).toEqual([])
    })
  })
})

describe("two tabs of the same account", () => {
  test("a turn that the browser does not give is asked for again", async () => {
    vi.spyOn(device.queue, "runAsOnlySender").mockRejectedValueOnce(new Error("no lock"))
    const { command } = device.submit(goalOf(ANA))
    await arrive()
    expect(device.gateway.sent).toEqual([])
    await pass(2_000)

    expect(device.gateway.sent).toEqual([command])
  })

  test("one sends at a time, and each command goes once", async () => {
    const other = reopen(device)
    const { command } = device.submit(goalOf(ANA))
    await arrive()
    other.commands.sendPending()
    await arrive()
    expect(other.gateway.sent).toEqual([])
    device.gateway.accept(device.matchWith(command, 61))
    await arrive()

    expect(other.gateway.sent).toEqual([])
    expect(other.commands.getPending()).toEqual([])
  })

  test("what the other one sent leaves this screen only with the match that has it", async () => {
    const other = reopen(device)
    const { command } = device.submit(goalOf(ANA))
    await arrive()
    device.queue.tellOtherTabs()
    await arrive()
    expect(other.shown.score).toEqual({ a: 1, b: 0 })

    const scores: number[] = []
    other.commands.subscribe(() => scores.push(other.shown.score.a))
    other.gateway.loaded = device.matchWith(command, 61)
    device.gateway.accept(device.matchWith(command, 61))
    await arrive()
    device.queue.tellOtherTabs()
    await arrive()

    expect(other.commands.getPending()).toEqual([])
    expect(new Set(scores)).toEqual(new Set([1]))
  })
})

test("the example of the engines has the same score before and after it is sent", async () => {
  const queue = new FakeQueue()
  for (const { at, command } of EXAMPLE_MATCH.commands) {
    await queue.append({ command, givenAtMs: second(at), givenAtWallMs: at * 1000 })
  }
  device = new Device({ queue })
  device.commands.sendPending()
  await arrive()
  expect(device.shown.score).toEqual(EXAMPLE_MATCH.score)
  const minutes = device.shown.events.map(({ id, minuteS }) => [id, minuteS])

  let state = stateOf(exampleMatch(), true)
  for (const { at, command } of EXAMPLE_MATCH.commands) {
    expect(device.gateway.sent.at(-1)).toEqual(command)
    const change = applyMatchCommand(state, command, second(at))
    if (change.accepted) state = change.state
    device.gateway.accept(withState(exampleMatch({ serverNow: instant(at) }), state))
    await arrive()
    expect(device.shown.score).toEqual(EXAMPLE_MATCH.score)
  }

  expect(device.commands.getPending()).toEqual([])
  expect(scoreOf(state.events, state.teams)).toEqual(EXAMPLE_MATCH.score)
  expect(device.server.match.events.map(({ id, minuteS }) => [id, minuteS])).toEqual(minutes)
})
