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

  it("answers null without any", () => {
    expect(pickCurrentSession([], now)).toBeNull()
  })
})
