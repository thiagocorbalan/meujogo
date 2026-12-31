import type { MatchPause } from "@meujogo/shared"
import { beforeEach, describe, expect, test, vi } from "vitest"
import type { MatchIntent } from "./command-of"
import { createMatchCommands, REPEATED_TAP_MS } from "./create-match-commands"
import { AnswerLost, CommandRefused, GatewayUnavailable, type GatewayCommand, type ReceivedMatch } from "./match-gateway"
import { newestMatch } from "./newest-match"
import { arrive, Device } from "./testing/device"
import { exampleMatch, idOf, instant, PLAYERS } from "./testing/example"

const { ANA, BIA, CAIO } = PLAYERS

let device: Device

beforeEach(() => {
  device = new Device()
})

const goalOf = (playerId: string): MatchIntent => ({ type: "goal", playerId, isPenalty: false })
const pauseOf = (number: number, from: number, to?: number): MatchPause => ({
  clientEventId: idOf(number),
  pausedAt: instant(from),
  resumedAt: to === undefined ? null : instant(to),
})
/** The match as another device left it, once this one gets to know it. */
const receive = (fields: Partial<ReceivedMatch>, elapsed: number) =>
  device.read(exampleMatch({ ...fields, serverNow: instant(elapsed), receivedAtMs: device.ms, receivedAtWallMs: device.ms + device.sleptMs }))

describe("a command", () => {
  test("shows before the server answers, and stays only once after it", async () => {
    const { command, settled } = device.submit(goalOf(ANA))
    expect(device.shown.score).toEqual({ a: 1, b: 0 })
    await arrive()
    expect(device.gateway.sent).toEqual([
      { type: "goal", playerId: ANA, isPenalty: false, clientEventId: idOf(101), playedS: 60, seenPauses: [] },
    ])
    device.gateway.accept(device.matchWith(command, 61))

    expect(await settled).toMatchObject({ isDone: true })
    expect(device.commands.getPending()).toEqual([])
    expect(device.shown.score).toEqual({ a: 1, b: 0 })
  })

  test("goes after the one before it has its answer, in the order they were given", async () => {
    const { gateway } = device
    const first = device.submit(goalOf(ANA))
    const second = device.submit(goalOf(CAIO))
    await arrive()
    expect(gateway.sent).toEqual([first.command])
    expect(device.shown.score).toEqual({ a: 1, b: 1 })
    gateway.accept(device.matchWith(first.command, 61))
    await arrive()

    expect(gateway.sent).toEqual([first.command, second.command])
    expect(device.shown.score).toEqual({ a: 1, b: 1 })
  })

  test("without a match on the screen, does nothing", () => {
    const nothing = async () => {}
    const { gateway, queue } = device
    const commands = createMatchCommands({
      gateway,
      queue,
      now: () => ({ ms: 0, wallMs: 0 }),
      newId: () => idOf(1),
      readServer: () => null,
      storeMatch: nothing,
      reread: nothing,
      canSend: () => true,
      onFailure: () => {},
      onNotKept: () => {},
      onRejected: async () => true,
      onStopped: () => {},
      onSent: () => {},
    })

    expect(commands.submit(goalOf(ANA))).toEqual({ status: "ignored" })
  })

  test("refused by the engines, is told and not even sent", async () => {
    receive({ endedAt: instant(30) }, 60)
    expect(device.commands.submit(goalOf(ANA))).toEqual({ status: "refused" })
    await arrive()

    expect(device.gateway.sent).toEqual([])
    expect(device.told.failures).toMatchObject([{ error: new CommandRefused("match_not_running"), command: { type: "goal" } }])
  })

  test("tells who listens, until they stop", () => {
    const onChange = vi.fn()
    const stop = device.commands.subscribe(onChange)
    device.submit(goalOf(ANA))
    expect(onChange).toHaveBeenCalledOnce()
    stop()
    device.submit(goalOf(CAIO))

    expect(onChange).toHaveBeenCalledOnce()
  })
})

describe("RN-064: the second tap on who just scored", () => {
  test("is ignored until 1.8 s, and then it is another goal", () => {
    device.submit(goalOf(ANA))
    device.ms += REPEATED_TAP_MS
    expect(device.commands.submit(goalOf(ANA))).toEqual({ status: "ignored" })
    expect(device.shown.score).toEqual({ a: 1, b: 0 })

    device.ms += 1
    device.submit(goalOf(ANA))
    expect(device.shown.score).toEqual({ a: 2, b: 0 })
  })

  test.each<[string, MatchIntent, MatchIntent]>([
    ["own goal", { type: "own_goal", playerId: ANA }, { type: "own_goal", playerId: ANA }],
    [
      "penalty, with another result",
      { type: "goal", playerId: ANA, isPenalty: true },
      { type: "missed_penalty", playerId: ANA, result: "saved" },
    ],
  ])("is ignored for the %s too", (_, first, second) => {
    device.submit(first)
    expect(device.commands.submit(second)).toEqual({ status: "ignored" })
    device.submitLater(second)

    expect(device.shown.events).toHaveLength(2)
  })

  test("does not hold anybody else", () => {
    device.submit(goalOf(ANA))
    device.submit(goalOf(BIA))
    device.submit(goalOf(CAIO))

    expect(device.shown.score).toEqual({ a: 2, b: 1 })
  })
})

test("of two answers out of order, the one with the newest hour of the server is the one that stays", () => {
  const newer = exampleMatch({ serverNow: instant(90) })
  const older = exampleMatch({ serverNow: instant(80) })

  expect(newestMatch(newer, older)).toBe(newer)
  expect(newestMatch(older, newer)).toBe(newer)
})

test("before the rules of the session are known, only the clock and the end can be asked", () => {
  device = new Device({ server: { assistsEnabled: undefined } })
  expect(device.commands.submit(goalOf(ANA))).toEqual({ status: "ignored" })

  device.submit({ type: "pause" })
  device.submit({ type: "finish" })
})

describe("the second of an event", () => {
  const minuteS = (match: ReceivedMatch) => match.events.map((event) => event.minuteS)

  test("comes from the hour of the server, with the clock of the device 10 minutes ahead", () => {
    device.ms = Date.parse(instant(0)) + 600_000
    receive({}, 30)
    device.ms += 15_000

    expect(device.submit(goalOf(ANA)).command).toMatchObject({ playedS: 45 })
  })

  test.each<MatchIntent>([
    goalOf(ANA),
    { type: "own_goal", playerId: ANA },
    { type: "missed_penalty", playerId: ANA, result: "saved" },
  ])("%o has every pause of the match on the screen, also the ones that are over", (intent) => {
    receive({ pauses: [pauseOf(7, 10, 20), pauseOf(8, 50)] }, 60)

    expect(device.submit(intent).command).toMatchObject({ playedS: 40, seenPauses: [idOf(7), idOf(8)] })
  })

  test.each<[string, MatchIntent]>([
    ["a goal", goalOf(ANA)],
    ["a pause", { type: "pause" }],
  ])("%s after the phone slept counts the time that only the clock on the wall saw, without asking the server", async (_, intent) => {
    const load = vi.spyOn(device.gateway, "load")
    device.sleptMs = 240_000
    device.submit(intent)
    await arrive()

    expect(device.gateway.sent).toMatchObject([{ playedS: 300 }])
    expect(load).not.toHaveBeenCalled()
  })

  test("a clock that was put back takes no time away", () => {
    device.sleptMs = -3_600_000

    expect(device.submit(goalOf(ANA)).command).toMatchObject({ playedS: 60 })
  })

  test.each([
    ["still open", pauseOf(7, 40), 70, 40],
    ["already over, tapped during it", pauseOf(7, 40, 100), 110, 40],
    ["already over, tapped after it", pauseOf(7, 40, 55), 70, 45],
  ])("moves on the screen to the real one when a pause arrives, %s", async (_, pause, elapsed, expected) => {
    const { command } = device.submit(goalOf(ANA))
    await arrive()
    expect(command).toMatchObject({ playedS: 60, seenPauses: [] })
    expect(minuteS(device.shown)).toEqual([60])

    device.ms = elapsed * 1000
    receive({ pauses: [pause] }, elapsed)
    expect(minuteS(device.shown)).toEqual([expected])

    device.gateway.accept(device.matchWith(command, elapsed + 1))
    await arrive()
    expect(device.commands.getPending()).toEqual([])
    expect(minuteS(device.shown)).toEqual([expected])
  })

  test("after the pause of this device, still without an answer, is where the time stopped", async () => {
    device.submit({ type: "pause" })
    device.ms += 30_000
    const { command } = device.submit(goalOf(ANA))
    expect(command).toMatchObject({ playedS: 60, seenPauses: [idOf(101)] })
    expect(minuteS(device.shown)).toEqual([60])

    await arrive()
    device.gateway.accept(device.matchWith(device.gateway.sent[0]!, 91))
    await arrive()
    expect(device.gateway.sent[1]).toEqual(command)
    expect(minuteS(device.matchWith(command, 92))).toEqual([60])
  })
})

describe("RN-072: pausing and resuming", () => {
  test("resumes the pause of another device, with how long it took", async () => {
    receive({ pauses: [pauseOf(7, 20)] }, 60)
    device.ms += 35_000
    device.submit({ type: "resume" })
    await arrive()

    expect(device.gateway.sent).toEqual([{ type: "resume", clientEventId: idOf(7), playedS: 20, pausedForS: 75 }])
  })

  test.each([120, 250])("a second tap %i ms later does not undo the first, even with its answer already here", async (gapMs) => {
    const tapTwice = async (first: "pause" | "resume", second: "pause" | "resume") => {
      const { settled } = device.submit({ type: first })
      await arrive()
      device.gateway.accept(device.matchWith(device.gateway.sent.at(-1)!, device.ms / 1000))
      await settled
      device.ms += gapMs
      expect(device.commands.submit({ type: second })).toEqual({ status: "ignored" })
      device.ms += 500
    }
    await tapTwice("pause", "resume")
    await tapTwice("resume", "pause")

    expect(device.gateway.sent.map(({ type }) => type)).toEqual(["pause", "resume"])
  })

  test("goes on with the pause still on its way, and both are sent with the seconds of their taps", async () => {
    device.submit({ type: "pause" })
    expect(device.commands.submit({ type: "resume" })).toEqual({ status: "ignored" })
    device.ms += 120_000
    device.submit({ type: "resume" })
    expect(device.shown.pauses).toEqual([pauseOf(101, 60, 180)])
    await arrive()
    device.ms += 60_000
    device.gateway.accept(device.matchWith(device.gateway.sent[0]!, 240))
    await arrive()

    expect(device.gateway.sent).toEqual([
      { type: "pause", clientEventId: idOf(101), playedS: 60 },
      { type: "resume", clientEventId: idOf(101), playedS: 60, pausedForS: 120 },
    ])
    expect(device.shown.pauses).toEqual([pauseOf(101, 60, 180)])
  })
})

describe("the end of the match", () => {
  test("waits for what was given before it, and changes nothing until the server answers", async () => {
    const goal = device.submit(goalOf(ANA))
    const { settled } = device.submit({ type: "finish" })
    await arrive()
    expect(device.shown.status).toBe("in_progress")
    device.gateway.accept(device.matchWith(goal.command, 61))
    await arrive()
    expect(device.gateway.sent[1]).toEqual({ type: "finish" })
    const finished = device.matchWith({ type: "finish" }, 62)
    device.gateway.accept(finished)

    expect(await settled).toEqual({ isDone: true, match: finished })
    expect(device.shown.status).toBe("finished")
  })

  test.each([
    ["did not get there", new GatewayUnavailable()],
    ["was refused", { status: "rejected", code: "player_not_on_field", message: "" } as const],
  ])("is not asked with a score that the server does not have, because a goal %s", async (_, answer) => {
    device.submit(goalOf(ANA))
    const { settled } = device.submit({ type: "finish" })
    await arrive()
    device.gateway.answer(answer)

    expect(await settled).toMatchObject({ isDone: false })
    expect(device.gateway.sent).toHaveLength(1)
  })

  test("refused, is told only to who asked", async () => {
    const { settled } = device.submit({ type: "finish" })
    await arrive()
    device.gateway.answer({ status: "rejected", code: "only_admin_before_time", message: "Só o admin pode encerrar antes." })

    expect(await settled).toMatchObject({ isDone: false, error: { code: "only_admin_before_time" } })
    expect(device.told.rejections).toEqual([])
  })

  describe("without an answer", () => {
    const OTHER: GatewayCommand = { type: "goal", clientEventId: idOf(9), playedS: 60, seenPauses: [], playerId: CAIO, isPenalty: false }

    async function loseAnswer(latest: ReceivedMatch) {
      const { settled } = device.submit({ type: "finish" })
      await arrive()
      device.gateway.loaded = latest
      device.gateway.answer(new AnswerLost())
      return settled
    }

    test("shows the match that goes on as it is now, and never asks again by itself", async () => {
      vi.useFakeTimers()
      const settlement = await loseAnswer(device.matchWith(OTHER, 62))
      device.commands.sendPending()
      await vi.advanceTimersByTimeAsync(600_000)
      vi.useRealTimers()

      expect(settlement).toMatchObject({ isDone: false })
      expect(device.shown.score).toEqual({ a: 0, b: 1 })
      expect(device.gateway.sent).toEqual([{ type: "finish" }])
      expect(device.queue.pending).toEqual([])
    })

    test("is done when the match read after it is over", async () => {
      const over = device.matchWith({ type: "finish" }, 62)

      expect(await loseAnswer(over)).toEqual({ isDone: true, match: over })
    })
  })
})
