import { describe, expect, it } from "vitest"
import {
  InvalidTransitionError,
  SessionAlreadyStartedError,
} from "./session-errors.js"
import {
  requireCancelable,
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
