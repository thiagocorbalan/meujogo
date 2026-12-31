import { describe, expect, it } from "vitest"
import {
  choiceAfterCorrection,
  requireNotVoided,
  requireOpenToCorrect,
  undoableEventIdOf,
  wasVoidedBy,
  type CorrectedMatch,
  type EventHistory,
} from "./match-correction.js"
import { NotLastEventError, SessionClosedError } from "./match-errors.js"
import type { MatchSummary } from "./match.js"

const event = (
  clientEventId: string,
  change: Partial<EventHistory> = {}
): EventHistory => ({
  clientEventId,
  recordedBy: "mila",
  isVoided: false,
  voidedBy: null,
  replaces: null,
  ...change,
})

describe("undoableEventIdOf (RN-073)", () => {
  const running = { endedAt: null }
  const undoable = (...events: EventHistory[]) =>
    undoableEventIdOf(running, events, "mila")

  it("is the last one that the account recorded, whatever others did since", () => {
    const events = [event("1"), event("2"), event("3", { recordedBy: "ana" })]
    expect(undoable(...events)).toBe("2")
    expect(undoableEventIdOf(running, events, "pedro")).toBeNull()
  })

  it("is none when the last one was voided, by the account or by another", () => {
    for (const voidedBy of ["mila", "ana", null]) {
      const last = event("2", { isVoided: true, voidedBy })
      expect(undoable(event("1"), last)).toBeNull()
    }
  })

  it("is never a correction, which does not hide the last one either", () => {
    const correction = event("3", { replaces: "1" })
    const corrected = event("1", { isVoided: true, voidedBy: "mila" })
    expect(undoable(corrected, event("2"), correction)).toBe("2")
    expect(undoable(corrected, correction)).toBeNull()
  })

  it("is none in a match that ended", () => {
    const ended = { endedAt: new Date(0) }
    expect(undoableEventIdOf(ended, [event("1")], "mila")).toBeNull()
  })
})

describe("an event that was already voided", () => {
  const voided = (voidedBy: string | null) => ({ isVoided: true, voidedBy })

  it("is known by who voided it", () => {
    expect(wasVoidedBy("mila", voided("mila"))).toBe(true)
    for (const other of [voided("ana"), voided(null), event("1")]) {
      expect(wasVoidedBy("mila", other)).toBe(false)
    }
  })

  it("is not there to undo", () => {
    expect(() => requireNotVoided(event("1"))).not.toThrow()
    expect(() => requireNotVoided(voided("ana"))).toThrow(NotLastEventError)
  })
})

describe("requireOpenToCorrect (RN-068)", () => {
  it("accepts only while the session is in progress", () => {
    expect(() => requireOpenToCorrect("in_progress")).not.toThrow()
    for (const status of ["closed", "voided"] as const) {
      expect(() => requireOpenToCorrect(status)).toThrow(SessionClosedError)
    }
  })
})

describe("choiceAfterCorrection (RN-068, RN-091)", () => {
  const match: MatchSummary = {
    id: "match_1",
    number: 1,
    status: "finished",
    teamAId: "yellow",
    teamBId: "red",
    advancingTeamId: null,
    queueTeamId: null,
    startedAt: new Date(0),
    endedAt: new Date(1),
  }
  const chosen = { ...match, advancingTeamId: "red" }
  const won = { a: 1, b: 0 }
  const lost = { a: 0, b: 1 }
  const drawn = { a: 1, b: 1 }
  const choice = (change: Partial<CorrectedMatch> = {}) =>
    choiceAfterCorrection({
      ...{ match, matches: [match], teamCount: 3 },
      ...{ before: won, after: drawn, ...change },
    })

  it("asks who stays when the win of either team becomes a draw", () => {
    expect(choice()).toBe("ask")
    expect(choice({ before: lost })).toBe("ask")
  })

  it("forgets who was chosen when somebody wins", () => {
    expect(choice({ match: chosen, before: drawn, after: won })).toBe("forget")
  })

  it.each<[string, Partial<CorrectedMatch>]>([
    ["somebody else wins", { after: lost }],
    [
      "a draw becomes another one",
      { match: chosen, before: { a: 0, b: 0 }, after: drawn },
    ],
    ["there are only 2 teams", { teamCount: 2 }],
    ["it is not the first match", { match: { ...match, number: 2 } }],
    ["the next match already started", { matches: [match, { number: 2 }] }],
    [
      "somebody wins after the next match started",
      {
        ...{ match: chosen, matches: [chosen, { number: 2 }] },
        ...{ before: drawn, after: won },
      },
    ],
  ])("changes nothing when %s", (_when, change) => {
    expect(choice(change)).toBe("keep")
  })
})
