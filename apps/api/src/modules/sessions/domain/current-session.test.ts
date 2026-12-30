import { describe, expect, it } from "vitest"
import { pickCurrentSession } from "./current-session.js"
import type { SessionStatus } from "./session-status.js"

const now = new Date("2026-12-29T15:00:00Z")

const session = (startsAt: string, status: SessionStatus = "preparing") => ({
  startsAt: new Date(startsAt),
  status,
})

const forgotten = session("2026-12-01T23:00:00Z")
const tonight = session("2026-12-29T23:00:00Z", "drawn")
const nextWeek = session("2027-01-05T23:00:00Z")
const rolling = session("2026-12-20T23:00:00Z", "in_progress")

describe("pickCurrentSession", () => {
  it("prefers the one in progress", () => {
    expect(pickCurrentSession([tonight, rolling, nextWeek], now)).toBe(rolling)
  })

  it("takes the closest one, so that a forgotten one does not hide it", () => {
    expect(pickCurrentSession([forgotten, nextWeek, tonight], now)).toBe(
      tonight
    )
  })

  it("takes a past one when it is the closest", () => {
    const today = session("2026-12-29T14:00:00Z")

    expect(pickCurrentSession([nextWeek, today], now)).toBe(today)
  })

  describe.each(["preparing", "drawn"] as const)(
    "with a %s one that never started",
    (status) => {
      const missed = session("2026-12-29T20:00:00-03:00", status)
      const lastSecond = new Date("2026-12-29T23:59:59-03:00")
      const midnight = new Date("2026-12-30T00:00:00-03:00")

      it("keeps it until the last second of its day in São Paulo", () => {
        expect(pickCurrentSession([missed, nextWeek], lastSecond)).toBe(missed)
      })

      it("gives way to the next one as soon as its day is over", () => {
        expect(pickCurrentSession([missed, nextWeek], midnight)).toBe(nextWeek)
      })

      it("keeps it while there is no next one", () => {
        expect(pickCurrentSession([missed], midnight)).toBe(missed)
      })

      it("gives way to the one in progress", () => {
        expect(pickCurrentSession([missed, nextWeek, rolling], midnight)).toBe(
          rolling
        )
        expect(pickCurrentSession([missed, rolling], lastSecond)).toBe(rolling)
      })
    }
  )

  it("answers null without any", () => {
    expect(pickCurrentSession([], now)).toBeNull()
  })
})
