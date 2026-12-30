import { describe, expect, it } from "vitest"
import {
  GoalkeepersLockedError,
  InvalidTransitionError,
  SessionAlreadyStartedError,
  TeamsLockedError,
} from "./session-errors.js"
import {
  requireCancelable,
  requireSetupOpen,
  requireTeamsUnlocked,
  requireTransition,
  type SessionStatus,
} from "./session-status.js"

const STATUSES: SessionStatus[] = [
  "preparing",
  "drawn",
  "in_progress",
  "closed",
  "canceled",
  "voided",
]

const ALLOWED = [
  "preparing > drawn",
  "drawn > preparing",
  "drawn > in_progress",
  "in_progress > closed",
  "preparing > canceled",
  "drawn > canceled",
  "closed > voided",
]

const PAIRS = STATUSES.flatMap((from) =>
  STATUSES.map((to) => ({ from, to, pair: `${from} > ${to}` }))
)

describe("requireTransition (RN-020)", () => {
  it.each(PAIRS.filter(({ pair }) => ALLOWED.includes(pair)))(
    "allows $pair",
    ({ from, to }) => {
      expect(() => requireTransition(from, to)).not.toThrow()
    }
  )

  it.each(PAIRS.filter(({ pair }) => !ALLOWED.includes(pair)))(
    "refuses $pair",
    ({ from, to }) => {
      expect(() => requireTransition(from, to)).toThrow(InvalidTransitionError)
    }
  )
})

describe("requireCancelable (RN-142)", () => {
  it.each(["preparing", "drawn"] as const)("allows %s", (status) => {
    expect(() => requireCancelable(status)).not.toThrow()
  })

  it.each(["in_progress", "closed", "voided"] as const)(
    "refuses %s, which has had a match",
    (status) => {
      expect(() => requireCancelable(status)).toThrow(
        SessionAlreadyStartedError
      )
    }
  )
})

describe("requireTeamsUnlocked (RN-046, RN-047)", () => {
  it.each(["preparing", "drawn"] as const)("allows %s", (status) => {
    expect(() => requireTeamsUnlocked(status)).not.toThrow()
  })

  it.each([
    ["in_progress", TeamsLockedError],
    ["closed", TeamsLockedError],
    ["voided", TeamsLockedError],
    ["canceled", InvalidTransitionError],
  ] as const)("refuses %s", (status, error) => {
    expect(() => requireTeamsUnlocked(status)).toThrow(error)
  })
})

describe("requireSetupOpen (RN-048, RN-051)", () => {
  it("allows drawn teams", () => {
    expect(() => requireSetupOpen("drawn")).not.toThrow()
  })

  it.each([
    ["preparing", InvalidTransitionError],
    ["canceled", InvalidTransitionError],
    ["in_progress", GoalkeepersLockedError],
    ["closed", GoalkeepersLockedError],
    ["voided", GoalkeepersLockedError],
  ] as const)("refuses %s", (status, error) => {
    expect(() => requireSetupOpen(status)).toThrow(error)
  })
})
