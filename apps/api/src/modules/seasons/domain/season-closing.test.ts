import { describe, expect, it } from "vitest"
import {
  closingBlockOf,
  notStartedIdsOf,
  requireClosable,
  suggestedNameOf,
  type OpenSession,
} from "./season-closing.js"
import {
  SeasonWithoutSessionsError,
  SessionInProgressError,
} from "./season-errors.js"

const PREPARING: OpenSession = { id: "s1", status: "preparing" }
const DRAWN: OpenSession = { id: "s2", status: "drawn" }
const RUNNING: OpenSession = { id: "s3", status: "in_progress" }

describe("closing a season (RN-131)", () => {
  it.each([
    [1, [], null],
    [1, [PREPARING, DRAWN], null],
    [1, [PREPARING, RUNNING], "session_in_progress"],
    [0, [RUNNING], "session_in_progress"],
    [0, [PREPARING], "season_without_sessions"],
  ])("with %i closed and %j is blocked by %s", (closed, open, block) => {
    expect(closingBlockOf({ closedSessions: closed }, open)).toBe(block)
  })

  it("throws the error of each block", () => {
    expect(() => requireClosable({ closedSessions: 1 }, [RUNNING])).toThrow(
      SessionInProgressError
    )
    expect(() => requireClosable({ closedSessions: 0 }, [])).toThrow(
      SeasonWithoutSessionsError
    )
    expect(() => requireClosable({ closedSessions: 1 }, [DRAWN])).not.toThrow()
  })

  it("takes to the next season the sessions that have not started", () => {
    expect(notStartedIdsOf([PREPARING, DRAWN, RUNNING])).toEqual(["s1", "s2"])
  })
})

describe("suggestedNameOf (RN-130)", () => {
  it.each([
    ["Verão", "2026-07-04T15:00:00Z", "2026"],
    ["2026", "2026-12-20T15:00:00Z", "2027"],
    ["2026", "2027-01-01T01:00:00Z", "2027"],
    ["2026", "2027-01-01T04:00:00Z", "2027"],
    ["2027", "2026-12-20T15:00:00Z", "2026"],
  ])("after %s, at %s, is %s", (current, now, suggested) => {
    expect(suggestedNameOf(current, new Date(now))).toBe(suggested)
  })
})
