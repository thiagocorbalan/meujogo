import { describe, expect, it } from "vitest"
import { applyMatchCommand } from "./apply-match-command.ts"
import { endClock } from "./end-clock.ts"
import { withClock, withinPlayedTime } from "./late-pause.ts"
import { PAUSE_1, PAUSE_2, clockWith, pause, second } from "./testing/clocks.ts"
import { goal, stateOf, stateWith, stay } from "./testing/states.ts"
import type { MatchState } from "./types.ts"

const SECONDS = [200, 300, 360, 480]
const goalsAt = (minutes: readonly (number | null)[]) =>
  minutes.map((minuteS, index) =>
    goal({ clientEventId: `goal-${String(index)}`, minuteS })
  )
const minutesOf = ({ events }: Pick<MatchState, "events">) =>
  events.map(({ minuteS }) => minuteS)
const secondsOf = ({ stays }: Pick<MatchState, "stays">) =>
  stays.map(({ enteredAtS, leftAtS }) => [enteredAtS, leftAtS])

/** A device without a connection paused at 300 for 120 seconds. It arrives at 480. */
const pauseOf = (playedS: number, clientEventId = PAUSE_1) =>
  ({ type: "pause", clientEventId, playedS }) as const
const resumeOf = (pausedForS: number, playedS = 300, clientEventId = PAUSE_1) =>
  ({ type: "resume", clientEventId, playedS, pausedForS }) as const

const pausedLate = (change: Partial<MatchState>) =>
  stateOf(applyMatchCommand(stateWith(change), pauseOf(300), second(480)))
const resumed = (state: MatchState, elapsed = 480) =>
  stateOf(applyMatchCommand(state, resumeOf(120), second(elapsed)))

describe("a pause that arrives late (RN-072)", () => {
  it("takes back the seconds of the events when it is over", () => {
    const state = resumed(pausedLate({ events: goalsAt(SECONDS) }))

    expect(minutesOf(state)).toEqual([200, 300, 300, 360])
  })

  it("takes back the entries and the exits", () => {
    const stays = [
      stay("ana", "A", { leftAtS: 200 }),
      stay("bia", "A", { enteredAtS: 200, leftAtS: 360 }),
      stay("gil", "A", { enteredAtS: 360, leftAtS: 400 }),
      stay("hugo", "A", { enteredAtS: 400, leftAtS: 480 }),
      stay("ivo", "A", { enteredAtS: 480 }),
    ]

    expect(secondsOf(resumed(pausedLate({ stays })))).toEqual([
      ...[
        [0, 200],
        [200, 300],
        [300, 300],
        [300, 360],
      ],
      [360, null],
    ])
  })

  it("changes nothing of an event but its second, also of a voided one", () => {
    const events = [
      goal({ minuteS: 480, isVoided: true }),
      goal({ clientEventId: "goal-2", minuteS: null }),
    ]

    expect(resumed(pausedLate({ events })).events).toEqual([
      goal({ minuteS: 360, isVoided: true }),
      goal({ clientEventId: "goal-2", minuteS: null }),
    ])
  })

  it("keeps what was recorded while nobody knows how long it takes", () => {
    const events = goalsAt(SECONDS)

    expect(minutesOf(pausedLate({ events }))).toEqual(SECONDS)
  })

  it("does not take the seconds back twice when it is repeated", () => {
    const once = resumed(pausedLate({ events: goalsAt(SECONDS) }))

    expect(resumed(once, 900)).toBe(once)
    expect(stateOf(applyMatchCommand(once, pauseOf(300), second(900)))).toBe(
      once
    )
  })

  it("leaves alone what was marked while it was open", () => {
    const marked = stateOf(
      applyMatchCommand(
        pausedLate({}),
        {
          ...{ type: "goal", clientEventId: "goal-1", playerId: "ana" },
          ...{ isPenalty: false, playedS: 500, seenPauses: [] },
        },
        second(500)
      )
    )

    expect(minutesOf(resumed(marked, 520))).toEqual([300])
  })

  it("takes who came in before it arrived and left while it was open off the field", () => {
    const state = pausedLate({
      stays: [stay("ana", "A", { enteredAtS: 480 }), stay("bia", "A")],
    })
    const injured = stateOf(
      applyMatchCommand(
        state,
        {
          ...{ type: "injury", clientEventId: "injury-1", outPlayerId: "ana" },
          ...{ playedS: 300, seenPauses: [PAUSE_1] },
          squad: {
            ...{ goalkeeperMode: "fixed", reservedGoalkeeperIds: [] },
            players: [],
          },
        },
        second(490)
      )
    )

    expect(secondsOf(resumed(injured, 490))).toEqual([
      [360, 360],
      [0, null],
    ])
  })

  it("counts only its own time after another one that was already taken back", () => {
    const once = resumed(pausedLate({ events: goalsAt([360, 480]) }))
    // Played 700 is the instant 820. The second pause is of 500 to 560.
    const scored = { ...once, events: [...once.events, ...goalsAt([540, 700])] }
    const again = stateOf(
      applyMatchCommand(scored, pauseOf(500, PAUSE_2), second(820))
    )
    const over = stateOf(
      applyMatchCommand(again, resumeOf(60, 500, PAUSE_2), second(820))
    )

    expect(minutesOf(over)).toEqual([300, 360, 500, 640])
  })

  it("holds when the pause ends in the middle of a second", () => {
    const state = stateWith({
      events: goalsAt([300, 301, 361, 480]),
      clock: clockWith([pause(PAUSE_1, 300, null)]),
    })
    const clock = clockWith([pause(PAUSE_1, 300, 360.5)])

    expect(minutesOf(withClock(state, clock))).toEqual([300, 300, 300, 419])
  })
})

describe("the end of a match that is paused", () => {
  it("takes everything after the start of the pause back to it", () => {
    const state = pausedLate({
      events: goalsAt(SECONDS),
      stays: [
        stay("ana", "A", { leftAtS: 360 }),
        stay("bia", "A", { enteredAtS: 360 }),
      ],
    })

    const ended = withClock(state, endClock(state.clock, second(600)))

    expect(minutesOf(ended)).toEqual([200, 300, 300, 300])
    expect(secondsOf(ended)).toEqual([
      [0, 300],
      [300, null],
    ])
    expect(ended.clock.endedAt).toBe(second(600))
  })

  it("changes nothing else when it is not paused", () => {
    const state = stateWith({
      events: goalsAt(SECONDS),
      clock: clockWith([pause(PAUSE_1, 100, 120)]),
    })
    const clock = endClock(state.clock, second(600))

    expect(withClock(state, clock)).toEqual({ ...state, clock })
  })
})

describe("withinPlayedTime", () => {
  it("shows no second beyond where an open pause stopped the time", () => {
    const state = pausedLate({
      events: goalsAt([...SECONDS, null]),
      stays: [
        stay("ana", "A", { leftAtS: 360 }),
        stay("bia", "A", { enteredAtS: 360 }),
        stay("caio", "B", { leftAtS: 200 }),
      ],
    })

    const shown = withinPlayedTime(state)

    expect(minutesOf(shown)).toEqual([200, 300, 300, 300, null])
    expect(secondsOf(shown)).toEqual([
      [0, 300],
      [300, null],
      [0, 200],
    ])
    expect(minutesOf(state)).toEqual([...SECONDS, null])
  })

  it("shows the same in a match that ended and may still go on", () => {
    const { clock, ...state } = pausedLate({ events: goalsAt([480]) })
    const ended = { ...state, clock: { ...clock, endedAt: second(600) } }

    expect(minutesOf(withinPlayedTime(ended))).toEqual([300])
  })

  it.each([[[]], [[pause(PAUSE_1, 300, 420)]]])(
    "is the match as it is without an open pause",
    (pauses) => {
      const state = stateWith({
        events: goalsAt([480]),
        clock: clockWith(pauses),
      })

      expect(withinPlayedTime(state)).toBe(state)
    }
  )
})
