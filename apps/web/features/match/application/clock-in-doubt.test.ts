import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { MatchIntent } from "./command-of"
import { AnswerLost, CommandRefused, GatewayUnavailable, SignInRequired, type ReceivedMatch } from "./match-gateway"
import { arrive, Device } from "./testing/device"
import { exampleMatch, idOf, instant, PLAYERS } from "./testing/example"

const { ANA, BIA, CAIO } = PLAYERS
const goalOf = (playerId: string): MatchIntent => ({ type: "goal", playerId, isPenalty: false })

let device: Device

beforeEach(async () => {
  vi.useFakeTimers()
  device = new Device()
  await arrive()
})

afterEach(() => {
  vi.useRealTimers()
})

/** The clocks come apart, and the device takes `countedS` of it as time that passed. */
const jump = (countedS: number) => {
  device.ms += countedS * 1000 + 1
  device.jumpedAtMs = device.ms
}
/** What the server says from now on: `elapsedS` since the start. */
const serverSays = (elapsedS: number): ReceivedMatch =>
  (device.gateway.loaded = exampleMatch({ serverNow: instant(elapsedS), receivedAtMs: device.ms, receivedAtWallMs: device.ms }))
const isOffline = () => (device.gateway.loaded = new GatewayUnavailable())
const pass = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms)
  await arrive()
}

describe("what is given after the clocks of the device came apart", () => {
  test.each([
    ["slept", 240, 300, 300],
    ["had its clock put 6 s ahead with the page hidden", 6, 60, 60],
    ["had its clock put 1 min ahead with the page hidden", 60, 60, 60],
    ["had its clock put 3 h ahead with the page hidden", 10_800, 60, 60],
    ["had its clock put back", 0, 60, 60],
    ["slept with the page on the screen", 0, 300, 300],
  ])("goes with the second that the server tells, when it %s", async (_, countedS, elapsedS, playedS) => {
    jump(countedS)
    serverSays(elapsedS)
    device.submit(goalOf(ANA))
    await arrive()

    expect(device.gateway.sent).toMatchObject([{ clientEventId: idOf(101), playedS }])
  })

  test("waits for the server, and is then as far from what was given before as it was", async () => {
    jump(10_800)
    isOffline()
    device.submit(goalOf(ANA))
    device.ms += 30_000
    device.submit({ type: "pause" })
    device.ms += 40_000
    device.submit({ type: "resume" })
    device.ms += 5_000
    device.submit(goalOf(CAIO))
    await arrive()
    expect(device.gateway.sent).toEqual([])
    expect(device.told.stops).toMatchObject([{ pending: { length: 4 } }])

    serverSays(135)
    const load = vi.spyOn(device.gateway, "load")
    await pass(2_000)
    for (let times = 0; times < 4; times += 1) {
      device.gateway.accept(device.matchWith(device.gateway.sent.at(-1)!, 136 + times))
      await arrive()
    }

    expect(device.gateway.sent).toMatchObject([
      { type: "goal", playedS: 60 },
      { type: "pause", playedS: 90 },
      { type: "resume", playedS: 90, pausedForS: 40 },
      { type: "goal", playedS: 95 },
    ])
    expect(load).toHaveBeenCalledTimes(1)
  })

  describe.each([
    ["had its clock put 1 h ahead with the page hidden", 3600, 60],
    ["slept with the page on the screen", 0, 300],
  ])("goes by the pause that was given in doubt, when it %s", (_, countedS, elapsedS) => {
    const readAgain = (passedS: number) => {
      device.ms += passedS * 1000
      device.read(serverSays(elapsedS + passedS))
    }

    test.each<[string, () => Promise<void>]>([
      ["before the server was reached", async () => void isOffline()],
      [
        "whose answer was lost",
        async () => {
          serverSays(elapsedS)
          await arrive()
          device.gateway.answer(new AnswerLost())
        },
      ],
    ])("%s, also once the match on the screen was read again", async (_, fail) => {
      jump(countedS)
      isOffline()
      device.submit({ type: "pause" })
      await fail()
      await arrive()
      readAgain(30)
      device.submit(goalOf(ANA))
      device.ms += 10_000
      device.submit({ type: "resume" })
      device.ms += 5_000
      device.submit(goalOf(CAIO))
      await arrive()
      while (device.commands.getPending().length > 0) {
        device.gateway.accept(device.matchWith(device.gateway.sent.at(-1)!, elapsedS + 50))
        await arrive()
      }

      expect(device.gateway.sent.slice(-4)).toMatchObject([
        { type: "pause", playedS: elapsedS },
        { type: "goal", playedS: elapsedS },
        { type: "resume", playedS: elapsedS, pausedForS: 40 },
        { type: "goal", playedS: elapsedS + 5 },
      ])
    })
  })

  test.each([
    ["is gone", null],
    ["cannot be read by this person", new CommandRefused("forbidden")],
  ])("keeps the second that it went with when the match %s, even if it can be read later", async (_, loaded) => {
    jump(240)
    device.gateway.loaded = loaded
    device.submit(goalOf(ANA))
    await arrive()
    device.gateway.answer(new AnswerLost())
    serverSays(60)
    device.read(serverSays(60))
    device.submit(goalOf(CAIO))
    await arrive()

    const [first, second] = device.gateway.sent
    expect(first).toMatchObject({ playedS: 300 })
    expect(second).toEqual(first)
  })

  describe("a pause that is ended again, because the first time", () => {
    const resumeAgain = async () => {
      device.ms += 60_000
      device.read({ ...device.server.match, serverNow: instant(160), receivedAtMs: device.ms })
      device.submit({ type: "resume" })
      await arrive()
      expect(device.gateway.sent.at(-1)).toMatchObject({ type: "resume", playedS: 60, pausedForS: 100 })
    }

    beforeEach(async () => {
      device.submit({ type: "pause" })
      await arrive()
      device.gateway.accept(device.matchWith(device.gateway.sent[0]!, 60))
      await arrive()
      device.ms += 40_000
      jump(0)
    })

    test("was not kept by the device, has its own length", async () => {
      vi.spyOn(device.queue, "append").mockRejectedValueOnce(new Error("no space"))
      serverSays(100)
      device.submit({ type: "resume" })
      device.submit(goalOf(ANA))
      await arrive()
      device.gateway.accept(device.matchWith(device.gateway.sent.at(-1)!, 100))
      await arrive()

      await resumeAgain()
    })

    test("was refused, has its own length", async () => {
      device.gateway.loaded = new CommandRefused("forbidden")
      device.submit({ type: "resume" })
      await arrive()
      device.gateway.answer({ status: "rejected", code: "forbidden", message: "" })
      await arrive()

      await resumeAgain()
    })
  })

  test("goes the same way each time that it is tried", async () => {
    jump(10_800)
    serverSays(60)
    device.submit(goalOf(ANA))
    await arrive()
    device.gateway.answer(new GatewayUnavailable())
    device.ms += 2_000
    await pass(2_000)

    const [first, second] = device.gateway.sent
    expect(second).toEqual(first)
  })

  test("is not sent for whoever has to sign in again", async () => {
    jump(0)
    device.gateway.loaded = new SignInRequired()
    device.submit(goalOf(ANA))
    await pass(60_000)

    expect(device.gateway.sent).toEqual([])
    expect(device.told.stops).toMatchObject([{ error: device.gateway.loaded }])
  })

  test.each([
    ["is gone", null],
    ["cannot be read by this person", new CommandRefused("forbidden")],
  ])("goes as it was given when the match %s, for the server to say it", async (_, loaded) => {
    jump(0)
    device.gateway.loaded = loaded
    device.submit(goalOf(ANA))
    await arrive()

    expect(device.gateway.sent).toMatchObject([{ playedS: 60 }])
  })
})

test("what was given before it, or after the server was read again, goes as it is", async () => {
  isOffline()
  device.submit(goalOf(ANA))
  await arrive()
  device.gateway.answer(new GatewayUnavailable())
  await arrive()
  jump(240)
  device.read({ ...exampleMatch(), serverNow: instant(300), receivedAtMs: device.ms })
  device.submit(goalOf(CAIO))
  await arrive()
  device.gateway.accept(device.matchWith(device.gateway.sent[1]!, 301))
  await arrive()

  expect(device.gateway.sent).toMatchObject([{ playedS: 60 }, { playedS: 60 }, { playerId: CAIO, playedS: 300 }])
})

test("an assist has no second to correct", async () => {
  device.submit(goalOf(ANA))
  await arrive()
  device.gateway.accept(device.matchWith(device.gateway.sent[0]!, 61))
  await arrive()
  jump(0)
  isOffline()
  device.submit({ type: "assist", goalEventId: idOf(101), assistPlayerId: BIA })
  await arrive()

  expect(device.gateway.sent.at(-1)).toMatchObject({ type: "assist" })
})
