import { beforeEach, describe, expect, test, vi } from "vitest"
import type { MatchIntent } from "./command-of"
import { SignInRequired } from "./match-gateway"
import { arrive, Device } from "./testing/device"
import { exampleMatch, idOf, PLAYERS } from "./testing/example"

const { ANA, BIA, CAIO } = PLAYERS
const goalOf = (playerId: string): MatchIntent => ({ type: "goal", playerId, isPenalty: false })
const refusal = (code: string) => ({ status: "rejected", code, message: "" }) as const

let device: Device

beforeEach(async () => {
  device = new Device()
  await arrive()
})

/** The match in another tab. */
async function open(): Promise<Device> {
  const other = new Device({ queue: device.queue, firstId: 201 })
  await arrive()
  return other
}

describe("before the queue is read", () => {
  test("nothing is taken, because the score may be missing something", async () => {
    const other = new Device({ queue: device.queue })
    expect(other.commands.getQueueStatus()).toBe("reading")
    expect(other.commands.submit(goalOf(ANA))).toEqual({ status: "ignored" })
    expect(other.commands.submit({ type: "finish" })).toEqual({ status: "ignored" })
    await arrive()

    expect(other.commands.getQueueStatus()).toBe("ready")
    expect(other.queue.pending).toEqual([])
    expect(other.gateway.sent).toEqual([])
  })

  test("a first reading that fails late does not take away what another one brought", async () => {
    let fail = () => {}
    vi.spyOn(device.queue, "read").mockImplementationOnce(() => new Promise((_, reject) => (fail = () => reject(new Error("late")))))
    const other = await open()
    device.queue.tellOtherTabs()
    await arrive()
    expect(other.commands.getQueueStatus()).toBe("ready")
    fail()
    await arrive()

    expect(other.commands.getQueueStatus()).toBe("ready")
  })

  test("a reading that fails is known, and asking to send reads again", async () => {
    vi.spyOn(device.queue, "read").mockRejectedValueOnce(new Error("broken"))
    const other = await open()
    expect(other.commands.getQueueStatus()).toBe("failed")
    other.commands.sendPending()
    await arrive()

    expect(other.commands.getQueueStatus()).toBe("ready")
  })
})

describe("a reading that answers late", () => {
  /** Another tab changed something, and the reading after it waits, with what the queue had when it was asked. */
  async function holdReading(): Promise<() => void> {
    const { pending, rejected } = device.queue
    let answer = () => {}
    vi.spyOn(device.queue, "read")
      .mockResolvedValueOnce({ pending, rejected })
      .mockImplementationOnce(() => new Promise((resolve) => (answer = () => resolve({ pending, rejected }))))
    device.queue.tellOtherTabs()
    await arrive()
    return () => answer()
  }

  test("does not take out of the score what was given meanwhile", async () => {
    const answer = await holdReading()
    const { settled } = device.submit(goalOf(ANA))
    const onSettled = vi.fn()
    void settled.then(onSettled)
    await arrive()
    answer()
    await arrive()

    expect(device.shown.score).toEqual({ a: 1, b: 0 })
    expect(onSettled).not.toHaveBeenCalled()
  })

  test("does not bring back what already has its answer", async () => {
    const { command } = device.submit(goalOf(ANA))
    await arrive()
    const answer = await holdReading()
    device.gateway.accept(device.matchWith(command, 61))
    await arrive()
    answer()
    await arrive()

    expect(device.commands.getPending()).toEqual([])
    expect(device.gateway.sent).toHaveLength(1)
  })
})

test("a tab opened while another one sends has what that one gave on its score", async () => {
  device.submit(goalOf(ANA))
  await arrive()
  const other = await open()

  expect(other.shown.score).toEqual({ a: 1, b: 0 })
  expect(other.gateway.sent).toEqual([])
})

describe("what was given here, sent by another tab and refused", () => {
  test("fails here too, with what was given about it, and is told why", async () => {
    const other = await open()
    device.submit(goalOf(CAIO))
    await arrive()
    const goal = other.submit(goalOf(ANA))
    const assist = other.submit({ type: "assist", goalEventId: idOf(201), assistPlayerId: BIA })
    await arrive()
    device.gateway.accept(device.matchWith(device.gateway.sent[0]!, 61))
    await arrive()
    device.gateway.answer(refusal("player_not_on_field"))
    await arrive()

    expect(await goal.settled).toMatchObject({ isDone: false, error: { code: "player_not_on_field" } })
    expect(await assist.settled).toMatchObject({ isDone: false })
    expect(other.told.rejections).toMatchObject([{ error: { code: "player_not_on_field" }, commands: [{ command: goal.command }] }])
    expect(other.gateway.sent).toEqual([])
    expect(device.told.rejections).toEqual([])
    expect(device.queue).toMatchObject({ pending: [], rejected: [] })
  })

  test("is not told by the tab that did not give it, which leaves it to who did", async () => {
    const other = await open()
    other.canTell = false
    device.submit(goalOf(CAIO))
    await arrive()
    const mine = device.submit(goalOf(BIA))
    const goal = other.submit(goalOf(ANA))
    await arrive()
    device.gateway.accept(device.matchWith(device.gateway.sent[0]!, 61))
    await arrive()
    device.gateway.answer(refusal("player_not_on_field"))
    await arrive()
    device.gateway.answer(refusal("player_not_on_field"))
    await arrive()

    expect(device.told.rejections).toMatchObject([{ commands: [{ command: mine.command }] }])
    expect(device.told.rejections[0]!.commands).toHaveLength(1)
    expect(device.queue.rejected).toMatchObject([{ command: goal.command }])
    other.canTell = true
    other.commands.sendPending()
    await arrive()
    expect(other.told.rejections).toMatchObject([{ commands: [{ command: goal.command }] }])
    expect(other.told.rejections[0]!.commands).toHaveLength(1)
  })

  test("is told by the tab that sent it when the device cannot write it down", async () => {
    const other = await open()
    device.submit(goalOf(CAIO))
    await arrive()
    const goal = other.submit(goalOf(ANA))
    await arrive()
    device.gateway.accept(device.matchWith(device.gateway.sent[0]!, 61))
    await arrive()
    device.queue.failing.add("reject")
    device.gateway.answer(refusal("player_not_on_field"))
    await arrive()

    expect(device.told.rejections).toMatchObject([{ commands: [{ command: goal.command }] }])
  })

  test("is told once, even when the device cannot take it out after that", async () => {
    device.queue.failing.add("dismissRejected")
    device.submit(goalOf(ANA))
    await arrive()
    device.gateway.answer(refusal("player_not_on_field"))
    await arrive()
    device.commands.sendPending()
    await arrive()
    expect(device.told.rejections).toHaveLength(1)
    device.queue.failing.clear()
    device.commands.sendPending()
    await arrive()

    expect(device.told.rejections).toHaveLength(1)
    expect(device.queue.rejected).toEqual([])
  })

  test("is told on opening when the tab that gave it is gone", async () => {
    const other = await open()
    other.canTell = false
    device.submit(goalOf(CAIO))
    await arrive()
    const goal = other.submit(goalOf(ANA))
    await arrive()
    device.gateway.accept(device.matchWith(device.gateway.sent[0]!, 61))
    await arrive()
    device.gateway.answer(refusal("player_not_on_field"))
    await arrive()
    const reopened = await open()
    reopened.commands.sendPending()
    await arrive()

    expect(reopened.told.rejections).toMatchObject([{ commands: [{ command: goal.command }] }])
    expect(device.queue.rejected).toEqual([])
  })
})

describe("once the account is gone", () => {
  test("keeps nothing in memory, takes nothing more and lets the device go", async () => {
    vi.useFakeTimers()
    const onChange = vi.fn()
    device.submit(goalOf(ANA))
    await arrive()
    device.commands.subscribe(onChange)
    device.isSignedIn = false
    device.commands.close()
    expect(device.queue.isClosed).toBe(false)
    device.gateway.answer(new SignInRequired())
    await vi.advanceTimersByTimeAsync(600_000)
    vi.useRealTimers()

    expect(device.commands.getPending()).toEqual([])
    expect(device.commands.submit(goalOf(CAIO))).toEqual({ status: "ignored" })
    expect(device.gateway.sent).toHaveLength(1)
    expect(onChange).not.toHaveBeenCalled()
    expect(device.queue).toMatchObject({ isClosed: true, pending: [{ command: { clientEventId: idOf(101) } }] })
  })

  test("does not try again what was waiting for a connection", async () => {
    vi.useFakeTimers()
    device.submit(goalOf(ANA))
    await arrive()
    device.gateway.answer(new Error("offline"))
    await arrive()
    expect(vi.getTimerCount()).toBe(1)
    device.commands.close()

    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
  })

  test("what the server took on the way still leaves the device", async () => {
    device.submit(goalOf(ANA))
    await arrive()
    device.isSignedIn = false
    device.commands.close()
    device.gateway.accept(exampleMatch())
    await arrive()

    expect(device.queue).toMatchObject({ isClosed: true, pending: [] })
  })
})
