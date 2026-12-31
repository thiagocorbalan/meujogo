import type { MatchPause } from "@meujogo/shared"
import { beforeEach, describe, expect, test } from "vitest"
import type { MatchIntent } from "./command-of"
import { CommandRefused, type ReceivedMatch } from "./match-gateway"
import { arrive, Device } from "./testing/device"
import { exampleMatch, idOf, instant, PLAYERS } from "./testing/example"

const { ANA, BIA, CAIO } = PLAYERS
const HOUR_MS = 60 * 60 * 1000
const goalOf = (playerId: string): MatchIntent => ({ type: "goal", playerId, isPenalty: false })
const ASSIST: MatchIntent = { type: "assist", goalEventId: idOf(101), assistPlayerId: BIA }
const refusal = (code: string) => ({ status: "rejected", code, message: `por ${code}` }) as const

let device: Device

beforeEach(async () => {
  device = new Device()
  await arrive()
})

const told = () => device.told.rejections.map(({ error, commands }) => [error.code, commands.map(({ command }) => command.type)])
const answerAll = async (code: string) => {
  await arrive()
  while (device.commands.getPending().length > 0) {
    device.gateway.answer(refusal(code))
    await arrive()
  }
}

describe("a command that the server refuses", () => {
  test.each([
    "place_taken",
    "not_last_event",
    "session_closed",
    "match_not_running",
    "forbidden",
    "not_found",
    "player_not_on_field",
    "something_new",
  ])("with %s leaves the score, is told and does not go again", async (code) => {
    const { settled } = device.submit(goalOf(ANA))
    await arrive()
    device.gateway.answer(refusal(code))

    expect(await settled).toMatchObject({ isDone: false, error: { code } })
    await arrive()
    expect(device.shown.score).toEqual({ a: 0, b: 0 })
    expect(told()).toEqual([[code, ["goal"]]])
    expect(device.told.rejections[0]?.error.message).toBe(`por ${code}`)
    device.commands.sendPending()
    await arrive()
    expect(device.gateway.sent).toHaveLength(1)
    expect(device.queue).toMatchObject({ pending: [], rejected: [] })
  })

  test("lets the next one go", async () => {
    device.submit(goalOf(ANA))
    const next = device.submit(goalOf(CAIO))
    await arrive()
    device.gateway.answer(refusal("player_not_on_field"))
    await arrive()

    expect(device.gateway.sent[1]).toEqual(next.command)
    expect(device.shown.score).toEqual({ a: 0, b: 1 })
  })

  test("takes along what was given about it, which is neither sent nor told", async () => {
    device.submit(goalOf(ANA))
    const assist = device.submit(ASSIST)
    const undo = device.submit({ type: "undo", targetId: idOf(101) })
    await arrive()
    device.gateway.answer(refusal("match_not_running"))

    expect(await assist.settled).toMatchObject({ isDone: false })
    expect(await undo.settled).toMatchObject({ isDone: false })
    await arrive()
    expect(device.gateway.sent).toHaveLength(1)
    expect(told()).toEqual([["match_not_running", ["goal"]]])
    expect(device.queue.pending).toEqual([])
  })

  test("with others for the same reason is told once, with all of them, and the others apart", async () => {
    device.submit(goalOf(ANA))
    device.submit({ type: "own_goal", playerId: CAIO })
    device.submit(goalOf(BIA))
    await arrive()
    device.gateway.answer(refusal("player_not_on_field"))
    await answerAll("match_not_running")

    expect(told()).toEqual([
      ["player_not_on_field", ["goal"]],
      ["match_not_running", ["own_goal", "goal"]],
    ])
  })

  test("without a way to tell now, is told when the match opens again", async () => {
    device.canTell = false
    device.submit(goalOf(ANA))
    await answerAll("session_closed")
    expect(device.told.rejections).toEqual([])

    device = new Device({ queue: device.queue })
    device.commands.sendPending()
    await arrive()
    expect(told()).toEqual([["session_closed", ["goal"]]])
    expect(device.gateway.sent).toEqual([])
    expect(device.queue.rejected).toEqual([])
  })

  test("that the device could not write down is told all the same, and does not go again from this page", async () => {
    device.queue.failing.add("reject")
    device.submit(goalOf(ANA))
    await answerAll("match_not_running")
    device.commands.sendPending()
    await arrive()

    expect(told()).toEqual([["match_not_running", ["goal"]]])
    expect(device.gateway.sent).toHaveLength(1)
    expect(device.shown.score).toEqual({ a: 0, b: 0 })
  })

  test("a goal that somebody voided since the try without an answer is told", async () => {
    const { command, settled } = device.submit(goalOf(ANA))
    await arrive()
    const recorded = device.matchWith(command, 61)
    device.gateway.accept(device.matchWith({ type: "undo", targetId: idOf(101) }, 62, recorded))

    expect(await settled).toMatchObject({ isDone: false })
    await arrive()
    expect(told()).toEqual([["voided_event", ["goal"]]])
    expect(device.shown.score).toEqual({ a: 0, b: 0 })
  })
})

describe("RN-181: what was given too long ago", () => {
  test("is known by its game, whatever the day of the tap", async () => {
    const GAME = "2026-11-10T23:00:00.000Z"
    device = new Device({ server: { gameStartsAt: GAME } })
    await arrive()
    device.submit(goalOf(ANA))
    await arrive()

    expect(device.queue.pending).toMatchObject([{ gameStartsAt: GAME }])
  })

  async function giveAndWait(hours: number, ...intents: MatchIntent[]) {
    device.isSignedIn = false
    intents.forEach((intent) => device.submit(intent))
    await arrive()
    const { queue, ms } = device
    device = new Device({ queue })
    device.ms = ms + hours * HOUR_MS
    device.commands.sendPending()
    await arrive()
  }

  test("goes until 24 h after the tap", async () => {
    await giveAndWait(24, goalOf(ANA))

    expect(device.gateway.sent).toHaveLength(1)
  })

  test.each([
    ["after them", 24.1],
    ["with a clock that was put back", -24.1],
  ])("does not go %s, with what was given about it, and is told once", async (_, hours) => {
    await giveAndWait(hours, goalOf(ANA), ASSIST, goalOf(CAIO))
    device.commands.sendPending()
    await arrive()

    expect(device.gateway.sent).toEqual([])
    expect(device.shown.score).toEqual({ a: 0, b: 0 })
    expect(told()).toEqual([["expired", ["goal", "goal"]]])
    expect(device.queue).toMatchObject({ pending: [], rejected: [] })
  })

  test("after 7 days is not even told", async () => {
    await giveAndWait(7 * 24 + 1, goalOf(ANA), ASSIST)

    expect(device.gateway.sent).toEqual([])
    expect(told()).toEqual([])
    expect(device.queue.pending).toEqual([])
  })
})

describe("a pause of this device that lost to one that was already open", () => {
  const OTHER = 7
  const pauseOf = (from: number, to?: number): MatchPause => ({
    clientEventId: idOf(OTHER),
    pausedAt: instant(from),
    resumedAt: to === undefined ? null : instant(to),
  })
  const withPauses = (...pauses: MatchPause[]): ReceivedMatch =>
    exampleMatch({ pauses, serverNow: instant(200), receivedAtMs: device.ms, receivedAtWallMs: device.ms })

  /** Paused here at 60 s and resumed at 180 s, with what the server has by the time that it knows. */
  async function pauseAndResume(server: ReceivedMatch, code = "invalid_match_request") {
    device.submit({ type: "pause" })
    device.ms += 120_000
    device.submit({ type: "resume" })
    device.gateway.loaded = server
    await arrive()
    device.gateway.accept(server)
    await arrive()
    device.gateway.answer(refusal(code))
    await arrive()
  }

  test.each(["invalid_match_request", "validation_failed", "unknown_pause"])(
    "from before the resume, ends with it, with how long it took (%s)",
    async (code) => {
      await pauseAndResume(withPauses(pauseOf(40)), code)
      expect(device.gateway.sent[2]).toEqual({ type: "resume", clientEventId: idOf(OTHER), playedS: 40, pausedForS: 140 })
      device.gateway.accept(withPauses(pauseOf(40, 180)))
      await arrive()

      expect(device.shown.pauses).toEqual([pauseOf(40, 180)])
      expect(told()).toEqual([])
    }
  )

  test.each([
    ["from after the resume, stays open", pauseOf(190)],
    ["that is already over, stays so", pauseOf(40, 100)],
  ])("%s, and nothing else is sent", async (_, pause) => {
    await pauseAndResume(withPauses(pause))

    expect(device.gateway.sent).toHaveLength(2)
    expect(device.shown.pauses).toEqual([pause])
    expect(device.queue.pending).toEqual([])
    expect(told()).toEqual([])
  })

  test("a resume refused for another reason is told", async () => {
    device.submit({ type: "pause" })
    device.ms += 120_000
    device.submit({ type: "resume" })
    await arrive()
    const paused = device.matchWith(device.gateway.sent[0]!, 181)
    device.gateway.loaded = paused
    device.gateway.accept(paused)
    await arrive()
    device.gateway.answer(refusal("invalid_match_request"))
    await arrive()

    expect(told()).toEqual([["invalid_match_request", ["resume"]]])
  })

  test("a pause that the server refuses takes its resume along", async () => {
    device.submit({ type: "pause" })
    device.ms += 120_000
    const { settled } = device.submit({ type: "resume" })
    await arrive()
    device.gateway.answer(refusal("match_not_running"))

    expect(await settled).toMatchObject({ isDone: false, error: expect.any(CommandRefused) as unknown })
    await arrive()
    expect(told()).toEqual([["match_not_running", ["pause"]]])
  })
})
