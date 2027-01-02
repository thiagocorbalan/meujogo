import { describe, expect, it } from "vitest"
import {
  goal,
  missedPenalty,
  ownGoal,
  stay,
  substitution,
} from "../match/testing/states.ts"
import type { MatchEvent, MatchStay } from "../match/types.ts"
import { playerStats } from "./player-stats.ts"
import { matchOf } from "./testing/matches.ts"
import type { PlayedMatch } from "./types.ts"

const STAYS = [stay("ana", "A"), stay("caio", "B")]
const MATCH = matchOf("m1", "A 1-0 B", { stays: STAYS })

const reading =
  (...matches: readonly PlayedMatch[]) =>
  () =>
    playerStats({ matches })

const withStay = (change: Partial<MatchStay>) =>
  reading({ ...MATCH, stays: [...STAYS, { ...stay("bia", "A"), ...change }] })

const withEvents = (...events: readonly MatchEvent[]) =>
  reading({ ...MATCH, events })

describe("playerStats: malformed data", () => {
  it("refuses a repeated match, a team against itself and impossible numbers", () => {
    expect(reading(MATCH, MATCH)).toThrow(RangeError)
    expect(reading({ ...MATCH, teamBId: "A", stays: [] })).toThrow(RangeError)
    expect(reading({ ...MATCH, goalsA: -1 })).toThrow(RangeError)
    expect(reading({ ...MATCH, playedS: -1 })).toThrow(RangeError)
    expect(reading({ ...MATCH, playedS: 1.5 })).toThrow(RangeError)
  })

  it("refuses a stay of another match or with impossible seconds", () => {
    expect(withStay({ teamId: "C" })).toThrow(RangeError)
    expect(withStay({ enteredAtS: -1 })).toThrow(RangeError)
    expect(withStay({ enteredAtS: 60, leftAtS: 59 })).toThrow(RangeError)
    expect(withStay({ leftAtS: Number.NaN })).toThrow(RangeError)
  })

  it("refuses an event with somebody who did not play", () => {
    const related = { relatedPlayerId: "bia" }

    expect(withEvents(goal({ playerId: "bia" }))).toThrow(RangeError)
    expect(withEvents(ownGoal({ playerId: "bia" }))).toThrow(RangeError)
    expect(withEvents(goal(related))).toThrow(RangeError)
    expect(withEvents(missedPenalty({ result: "saved", ...related }))).toThrow(
      RangeError
    )
  })

  it("refuses an event of another match, in an impossible second or repeated", () => {
    expect(withEvents(goal({ teamId: "C" }))).toThrow(RangeError)
    expect(withEvents(goal({ minuteS: -1 }))).toThrow(RangeError)
    expect(withEvents(goal({ minuteS: 1.5 }))).toThrow(RangeError)
    expect(withEvents(goal(), goal())).toThrow(RangeError)
  })
})

describe("playerStats: data that looks odd and is right", () => {
  it("accepts a voided event and a change of players with who did not play", () => {
    expect(
      withEvents(
        goal({ playerId: "bia", isVoided: true }),
        substitution({ playerId: "bia", relatedPlayerId: "gil" })
      )
    ).not.toThrow()
  })

  it("accepts seconds beyond the end and a stay without any length", () => {
    expect(withStay({ enteredAtS: 605, leftAtS: 605 })).not.toThrow()
    expect(withEvents(goal({ minuteS: 605 }))).not.toThrow()
  })
})
