import { describe, expect, it } from "vitest"
import { requireStartAllowed } from "./scheduling.js"
import {
  SessionAlreadyExistsError,
  SessionInProgressError,
  SessionSameDayError,
} from "./session-errors.js"
import type { SessionStatus } from "./session-status.js"

const saoPaulo = (time: string) => new Date(`${time}-03:00`)

const EIGHT = saoPaulo("2026-12-29T20:00")
const TEN = saoPaulo("2026-12-29T22:00")

function refusalOf(
  start: { startsAt?: Date; confirmSameDay?: boolean },
  nearby: { startsAt: Date; status: SessionStatus }[],
  isAnyInProgress = false
): unknown {
  try {
    requireStartAllowed(
      { startsAt: TEN, confirmSameDay: false, ...start },
      { isAnyInProgress, nearby }
    )
    return null
  } catch (error) {
    return error
  }
}

const at = (startsAt: Date, status: SessionStatus = "preparing") => ({
  startsAt,
  status,
})

describe("requireStartAllowed", () => {
  it("allows a free day", () => {
    expect(refusalOf({}, [])).toBeNull()
    expect(refusalOf({}, [at(saoPaulo("2026-12-30T00:01"))])).toBeNull()
  })

  it("refuses while a session is in progress, even confirmed (RN-021)", () => {
    expect(refusalOf({ confirmSameDay: true }, [], true)).toBeInstanceOf(
      SessionInProgressError
    )
  })

  it.each(["preparing", "drawn", "in_progress", "closed", "voided"] as const)(
    "refuses the same time as a %s one, even confirmed (RN-030)",
    (status) => {
      expect(
        refusalOf({ confirmSameDay: true }, [at(new Date(TEN), status)])
      ).toBeInstanceOf(SessionAlreadyExistsError)
    }
  )

  it("asks for a confirmation on the same day, telling the first time (RN-030)", () => {
    const error = refusalOf({}, [at(saoPaulo("2026-12-29T21:00")), at(EIGHT)])

    expect(error).toBeInstanceOf(SessionSameDayError)
    expect(error).toMatchObject({
      details: { startsAt: "2026-12-29T23:00:00.000Z" },
    })
    expect(refusalOf({ confirmSameDay: true }, [at(EIGHT)])).toBeNull()
  })

  it.each([
    ["2026-12-29T23:59", "2026-12-29T00:01", true],
    ["2026-12-29T23:59", "2026-12-30T00:01", false],
    ["2026-12-30T00:01", "2026-12-29T23:59", false],
  ])(
    "follows midnight in São Paulo: %s after %s",
    (start, other, isRefused) => {
      const error = refusalOf({ startsAt: saoPaulo(start) }, [
        at(saoPaulo(other)),
      ])

      expect(error instanceof SessionSameDayError).toBe(isRefused)
    }
  )

  it("does not count canceled ones, nor voided ones for the day", () => {
    expect(refusalOf({}, [at(TEN, "canceled")])).toBeNull()
    expect(refusalOf({}, [at(EIGHT, "canceled")])).toBeNull()
    expect(refusalOf({}, [at(EIGHT, "voided")])).toBeNull()
  })

  it("tells of the session in progress first, and of the same time next", () => {
    const nearby = [at(EIGHT), at(TEN)]

    expect(refusalOf({}, nearby, true)).toBeInstanceOf(SessionInProgressError)
    expect(refusalOf({}, nearby)).toBeInstanceOf(SessionAlreadyExistsError)
  })
})
