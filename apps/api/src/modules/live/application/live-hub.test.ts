import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { LiveUpdatesUnavailableError } from "../domain/live-errors.js"
import type { ConfirmAccess, LiveMessage, LiveSeat } from "./live-channel.js"
import { LiveHub } from "./live-hub.js"

const READY = { type: "ready" }
const PING = { type: "ping" }
const GOAL = { type: "update", changes: ["match"], matchId: "match_1" }

let hub: LiveHub
let failures: unknown[]
/** How many connections there were when each fill was reported. */
let refusals: number[]

beforeEach(() => {
  vi.useFakeTimers()
  failures = []
  refusals = []
  hub = new LiveHub(
    (error) => failures.push(error),
    (connections) => refusals.push(connections)
  )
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

    it("ends the oldest one, adding up the groups and the sessions", () => {
      const other = listen({ userId: "rui" })
      const [first, second, ...others] = fill()

      const latest = listen()

      expect(first?.state.hasEnded).toBe(true)
      for (const { state } of [other, ...others, latest]) {
        expect(state.hasEnded).toBe(false)
      }
      expect(second?.state.hasEnded).toBe(false)
      expect(hub.connectionCount).toBe(11)
      expect(vi.getTimerCount()).toBe(11)

      listen()
      expect(second?.state.hasEnded).toBe(true)
      expect(hub.connectionCount).toBe(11)
    })

    it("ends nobody after one leaves", () => {
      const [first, second] = fill()

      first?.channel.close()
      first?.channel.close()
      listen()

      expect(second?.state.hasEnded).toBe(false)
      expect(hub.connectionCount).toBe(10)
    })
  })

  describe("limit of 1000 connections of the server", () => {
    const fill = () => {
      for (let index = 0; index < 1000; index++) {
        listen({ userId: `user_${String(index % 100)}` })
      }
    }

    it("refuses one more, until a place is given back", () => {
      const { channel } = listen()
      for (let index = 0; index < 999; index++) {
        listen({ userId: `user_${String(index)}` })
      }

      expect(() => listen({ userId: "rui" })).toThrow(
        LiveUpdatesUnavailableError
      )
      expect(hub.connectionCount).toBe(1000)
      expect(vi.getTimerCount()).toBe(1000)

      channel.close()
      expect(() => listen({ userId: "rui" })).not.toThrow()
    })

    it("reports once that it is full, and again only after it had room", () => {
      const channels = Array.from({ length: 1000 }, (_, index) =>
        listen({ userId: `user_${String(index)}` })
      )
      const refuse = () =>
        expect(() => listen({ userId: "rui" })).toThrow(
          LiveUpdatesUnavailableError
        )
      const leave = (count: number) => {
        for (const { channel } of channels.splice(0, count)) channel.close()
      }
      const enter = (count: number) => {
        for (let index = 0; index < count; index++) {
          channels.push(listen({ userId: `new_${String(index)}` }))
        }
      }
      expect(refusals).toEqual([])

      refuse()
      refuse()
      expect(refusals).toEqual([1000])

      leave(1)
      enter(1)
      refuse()
      expect(refusals).toEqual([1000])

      leave(100)
      enter(100)
      refuse()
      expect(refusals).toEqual([1000, 1000])
    })

    it("lets an account trade its oldest one for another", () => {
      fill()

      expect(() => listen({ userId: "user_1" })).not.toThrow()
      expect(hub.connectionCount).toBe(1000)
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
