import type { MatchClock } from "@meujogo/engines"
import { beforeEach, describe, expect, it } from "vitest"
import { ClockWriter } from "./clock-writer.js"
import type { StoredEvent } from "./ports/match-event-store.js"
import type { Participation } from "./ports/match-store.js"

const START = Date.parse("2026-12-29T23:00:00Z")
const second = (elapsed: number) => START + elapsed * 1000
const ref = { groupId: "group_1", sessionId: "tonight", matchId: "match_1" }

const pauseUntil = (resumedAt: number | null) => ({
  ...{ clientEventId: "pause_1", pausedAt: second(300) },
  resumedAt: resumedAt === null ? null : second(resumedAt),
})
const clockWith = (...pauses: MatchClock["pauses"]): MatchClock => ({
  ...{ startedAt: START, endedAt: null, pauses },
})

const stay = (id: string, enteredAtS: number, leftAtS: number | null) =>
  ({
    ...{ ...ref, id, playerId: `player_${id}`, teamId: "yellow" },
    ...{ role: "outfield", enteredAtS, leftAtS },
  }) as Participation

const goal = (
  clientEventId: string,
  minuteS: number | null,
  isVoided = false
) =>
  ({
    ...{ type: "goal", clientEventId, teamId: "yellow", playerId: "ana" },
    ...{ relatedPlayerId: null, minuteS, isPenalty: false, isVoided },
  }) as StoredEvent

/** Every write, in order. */
let writes: [write: string, ...unknown[]][]
let clocks: ClockWriter

beforeEach(() => {
  writes = []
  const record =
    (write: string) =>
    async (...args: unknown[]) => {
      writes.push([write, ...args])
    }
  clocks = new ClockWriter(
    { savePause: record("pause"), correctStays: record("stays") },
    { correctMinutes: record("minutes") }
  )
})

const RECORDED = {
  stays: [stay("1", 0, 360), stay("2", 360, null), stay("3", 0, null)],
  events: [
    goal("before", 200),
    goal("after", 480),
    goal("voided", 480, true),
    goal("unknown", null),
  ],
}

describe("ClockWriter", () => {
  it("saves only the pause while it is open", async () => {
    const clock = clockWith(pauseUntil(null))

    await clocks.save(ref, {
      recorded: { ...RECORDED, clock: clockWith() },
      ...{ clock, now: second(480) },
    })

    expect(writes).toEqual([
      ["pause", ref, expect.objectContaining({ resumedAt: null })],
    ])
  })

  it("saves the end of the pause and only the seconds that it changed", async () => {
    await clocks.save(ref, {
      recorded: { ...RECORDED, clock: clockWith(pauseUntil(null)) },
      ...{ clock: clockWith(pauseUntil(420)), now: second(490) },
    })

    expect(writes).toEqual([
      [
        ...["pause", ref],
        expect.objectContaining({
          resumedAt: new Date(second(420)),
          resumeReceivedAt: new Date(second(490)),
        }),
      ],
      [
        ...["stays", ref],
        [
          { id: "1", enteredAtS: 0, leftAtS: 300 },
          { id: "2", enteredAtS: 300, leftAtS: null },
        ],
      ],
      [
        ...["minutes", ref],
        [
          { clientEventId: "after", minuteS: 360 },
          { clientEventId: "voided", minuteS: 360 },
        ],
      ],
    ])
  })

  it("corrects nothing when the pause arrived on time", async () => {
    await clocks.save(ref, {
      recorded: {
        ...{ stays: [stay("1", 0, null)], events: [goal("before", 300)] },
        clock: clockWith(pauseUntil(null)),
      },
      ...{ clock: clockWith(pauseUntil(420)), now: second(420) },
    })

    expect(writes.map(([write]) => write)).toEqual(["pause"])
  })

  it("leaves alone a pause that was already saved", async () => {
    const saved = pauseUntil(420)
    const next = {
      ...{ clientEventId: "pause_2", pausedAt: second(500), resumedAt: null },
    }

    await clocks.save(ref, {
      recorded: { stays: [], events: [], clock: clockWith(saved) },
      ...{ clock: clockWith(saved, next), now: second(500) },
    })

    expect(writes).toEqual([
      ["pause", ref, expect.objectContaining({ clientEventId: "pause_2" })],
    ])
  })
})
