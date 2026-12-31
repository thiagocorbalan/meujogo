import type { MatchCommand } from "@meujogo/engines"
import { beforeEach, describe, expect, test, vi } from "vitest"
import type { MatchIntent } from "./command-of"
import { COMMANDS_PENDING } from "./command-sender"
import { AnswerLost, SignInRequired, type GatewayCommand, type ReceivedMatch } from "./match-gateway"
import { arrive, Device } from "./testing/device"
import { idOf, instant, PLAYERS } from "./testing/example"

const { ANA, CAIO } = PLAYERS
const goalOf = (playerId: string): MatchIntent => ({ type: "goal", playerId, isPenalty: false })

let device: Device

beforeEach(async () => {
  device = new Device()
  await arrive()
})

describe("the end of the match", () => {
  test("changes nothing until the server answers", async () => {
    const { settled } = device.submit({ type: "finish" })
    await arrive()
    expect(device.shown.status).toBe("in_progress")
    const finished = device.matchWith({ type: "finish" }, 62)
    device.gateway.accept(finished)

    expect(await settled).toEqual({ isDone: true, match: finished })
    expect(device.shown.status).toBe("finished")
  })

  test("is refused at the tap while a goal of the score has no answer, whatever the answer is", async () => {
    device.submit(goalOf(ANA))
    await arrive()
    expect(device.commands.submit({ type: "finish" })).toMatchObject({ status: "refused", error: { code: COMMANDS_PENDING } })
    device.gateway.answer({ status: "rejected", code: "player_not_on_field", message: "" })
    await arrive()

    expect(device.shown.score).toEqual({ a: 0, b: 0 })
    expect(device.gateway.sent).toHaveLength(1)
  })

  test("refused with a goal that waits for the sign-in, tries the goal again, which asks for it once more", async () => {
    const { command } = device.submit(goalOf(ANA))
    await arrive()
    device.gateway.answer(new SignInRequired())
    await arrive()
    expect(device.commands.submit({ type: "finish" }).status).toBe("refused")
    await arrive()
    device.gateway.answer(new SignInRequired())
    await arrive()

    expect(device.gateway.sent).toEqual([command, command])
    expect(device.told.stops.map(({ isRepeated }) => isRepeated)).toEqual([false, false])
  })

  test("is refused when its turn finds in the queue what another tab gave, which goes instead", async () => {
    const command: MatchCommand = { type: "goal", clientEventId: idOf(9), playedS: 60, seenPauses: [], playerId: ANA, isPenalty: false }
    const { settled } = device.submit({ type: "finish" })
    await device.queue.append({ command, givenAtMs: Date.parse(instant(60)), givenAtWallMs: device.ms })

    expect(await settled).toMatchObject({ isDone: false, error: { code: COMMANDS_PENDING } })
    await arrive()
    expect(device.gateway.sent).toEqual([command])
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
