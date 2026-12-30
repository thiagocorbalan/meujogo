import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import {
  LiveUpdatesUnavailableError,
  TooManyLiveConnectionsError,
} from "../domain/live-errors.js"
import type { ConfirmAccess, LiveMessage, LiveSeat } from "./live-channel.js"
import { LiveHub } from "./live-hub.js"

const READY = { type: "ready" }
const PING = { type: "ping" }
const GOAL = { type: "update", changes: ["match"], matchId: "match_1" }

let hub: LiveHub
let failures: unknown[]

beforeEach(() => {
  vi.useFakeTimers()
  failures = []
  hub = new LiveHub((error) => failures.push(error))
})

afterEach(() => {
  vi.useRealTimers()
})

function listen(
  seat: Partial<LiveSeat> = {},
  confirmAccess: ConfirmAccess = async () => {}
) {
  const received: LiveMessage[] = []
  const state = { hasEnded: false }
  const channel = hub.open(
    { groupId: "group_1", sessionId: "tonight", userId: "ana", ...seat },
    {
      receive: (message) => received.push(message),
      end: () => {
        state.hasEnded = true
      },
    },
    confirmAccess
  )
  return { received, state, channel }
}

const publishGoal = () =>
  hub.publish({
    groupId: "group_1",
    sessionId: "tonight",
    changes: ["match"],
    matchId: "match_1",
  })

describe("LiveHub", () => {
  it("says that it is ready, and then what changed", () => {
    const { received } = listen()

    publishGoal()

    expect(received).toEqual([READY, GOAL])
  })

  it("only tells who listens to that session, of that group", () => {
    const here = listen({ userId: "rui" })
    const others = [
      listen({ sessionId: "another" }),
      listen({ groupId: "group_2" }),
    ]

    publishGoal()

    expect(here.received).toEqual([READY, GOAL])
    for (const { received } of others) expect(received).toEqual([READY])
  })

  it("carries only what to read again, whatever comes along (RN-216)", () => {
    const { received } = listen()
    const change = {
      groupId: "group_1",
      sessionId: "tonight",
      changes: ["match"],
      matchId: "match_1",
      score: 3,
      playerName: "Pedro",
    } as const

    hub.publish(change)

    expect(Object.keys(received[1] ?? {})).toEqual([
      "type",
      "changes",
      "matchId",
    ])
  })

  it("stops when the listener leaves, timer included", () => {
    const { received, channel, state } = listen()

    channel.close()
    channel.close()
    publishGoal()
    vi.advanceTimersByTime(60_000)

    expect(received).toEqual([READY])
    expect(state.hasEnded).toBe(false)
    expect(hub.connectionCount).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  describe("every 30 seconds", () => {
    it("confirms the access and gives a sign of life", async () => {
      const confirmAccess = vi.fn(async () => {})
      const { received } = listen({}, confirmAccess)

      await vi.advanceTimersByTimeAsync(29_999)
      expect(received).toEqual([READY])
      await vi.advanceTimersByTimeAsync(1)
      expect(received).toEqual([READY, PING])
      await vi.advanceTimersByTimeAsync(30_000)

      expect(received).toEqual([READY, PING, PING])
      expect(confirmAccess).toHaveBeenCalledTimes(2)
    })

    it("ends who lost the access, without a last message", async () => {
      const { received, state } = listen({}, () =>
        Promise.reject(new NotFoundError())
      )

      await vi.advanceTimersByTimeAsync(30_000)
      publishGoal()

      expect(state.hasEnded).toBe(true)
      expect(received).toEqual([READY])
      expect(hub.connectionCount).toBe(0)
      expect(vi.getTimerCount()).toBe(0)
      expect(failures).toEqual([])
    })

    it("ends when the access cannot be read, and reports it", async () => {
      const failure = new Error("refused")
      const { state } = listen({}, () => Promise.reject(failure))

      await vi.advanceTimersByTimeAsync(30_000)

      expect(state.hasEnded).toBe(true)
      expect(failures).toEqual([failure])
    })

    it("ends when the previous answer has not come yet", async () => {
      const { state } = listen({}, () => new Promise(() => {}))

      await vi.advanceTimersByTimeAsync(30_000)
      expect(state.hasEnded).toBe(false)
      await vi.advanceTimersByTimeAsync(30_000)

      expect(state.hasEnded).toBe(true)
      expect(hub.connectionCount).toBe(0)
    })

    it("says nothing to who left while the answer was awaited", async () => {
      let answer = () => {}
      const { received, channel } = listen(
        {},
        () => new Promise((resolve) => (answer = resolve))
      )

      await vi.advanceTimersByTimeAsync(30_000)
      channel.close()
      answer()
      await vi.advanceTimersByTimeAsync(0)

      expect(received).toEqual([READY])
    })
  })

  describe("limit of 10 connections of an account", () => {
    const fill = () =>
      Array.from({ length: 10 }, (_, index) =>
        listen({
          groupId: `group_${String(index % 3)}`,
          sessionId: `session_${String(index)}`,
        })
      )

    it("adds up the groups and the sessions, and leaves the others alone", () => {
      fill()

      expect(() => listen()).toThrow(TooManyLiveConnectionsError)
      expect(() => listen({ userId: "rui" })).not.toThrow()
      expect(hub.connectionCount).toBe(11)
      expect(vi.getTimerCount()).toBe(11)
    })

    it("gives the place back when one leaves", () => {
      const [first] = fill()

      first?.channel.close()
      first?.channel.close()

      expect(() => listen()).not.toThrow()
      expect(() => listen()).toThrow(TooManyLiveConnectionsError)
    })

    it("gives the place back when the access is lost", async () => {
      for (let count = 0; count < 10; count++) {
        listen({}, () => Promise.reject(new NotFoundError()))
      }

      await vi.advanceTimersByTimeAsync(30_000)

      expect(() => listen()).not.toThrow()
    })
  })

  it("ends everyone when the server stops, and takes nobody else", () => {
    const listeners = [listen(), listen({ userId: "rui" })]

    hub.closeAll()

    expect(listeners.map(({ state }) => state.hasEnded)).toEqual([true, true])
    expect(hub.connectionCount).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    expect(() => listen()).toThrow(LiveUpdatesUnavailableError)
  })
})
