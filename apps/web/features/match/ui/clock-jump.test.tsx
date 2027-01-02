import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { Match } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { button, matchWith, openMatch, PLACE, ROUTES, WITHOUT_ASSISTS } from "./testing"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", PLACE.sessionId, "matches", PLACE.matchId],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
})

afterEach(() => {
  show("visible")
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const PLAYED_S = 180
const lost = () => Promise.reject(new TypeError("Failed to fetch"))
/** The match of the server, once it has been played for `playedS`. */
const playedFor = (playedS: number, fields: Partial<Match> = {}) => {
  const match = matchWith([])
  return { ...match, serverNow: new Date(Date.parse(match.startedAt) + playedS * 1000).toISOString(), ...fields }
}
const label = (playedS: number) => {
  const left = Math.max(0, 600 - playedS)
  return [Math.floor(left / 60), left % 60].map((part) => String(part).padStart(2, "0")).join(":")
}
const showsPlayed = (playedS: number) => waitFor(() => expect(screen.getByRole("timer").textContent).toContain(label(playedS)))

function show(state: "visible" | "hidden") {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state)
  act(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })))
}

/** Between the two clocks, with the page on the screen or not. */
function jump(seconds: number, state: "visible" | "hidden") {
  show(state)
  vi.setSystemTime(Date.now() + seconds * 1000)
  show("visible")
}

const JUMPS = [6, 60, 3 * 3600, -3 * 3600]

describe.each(JUMPS)("the clock of the device goes %i s ahead", (seconds) => {
  test.each(["visible", "hidden"] as const)("and a goal has the second of the server, with the page %s", async (state) => {
    const api = await openMatch(playedFor(PLAYED_S), WITHOUT_ASSISTS)
    api.handlers[ROUTES.events] = () => new Promise(() => {})
    jump(seconds, state)
    fireEvent.click(button("Marcar gol de Ana"))

    await waitFor(() => expect(api.writes()).toHaveLength(1))
    expect(api.writes()[0]?.body).toMatchObject({ playedS: PLAYED_S })
    await showsPlayed(PLAYED_S)
  })

  test("on the screen and without a network, and the time goes on as it was", async () => {
    const api = await openMatch(playedFor(PLAYED_S), WITHOUT_ASSISTS)
    api.handlers[ROUTES.match] = lost
    jump(seconds, "visible")
    vi.advanceTimersByTime(5_000)

    await showsPlayed(PLAYED_S + 5)
  })
})

test.each([6, 60, 300])("a device that slept %i s without a network counts it, and what was given is right once it is back", async (seconds) => {
  const api = await openMatch(playedFor(PLAYED_S), WITHOUT_ASSISTS)
  Object.assign(api.handlers, { [ROUTES.match]: lost, [ROUTES.events]: lost })
  jump(seconds, "hidden")
  await showsPlayed(PLAYED_S + seconds)
  fireEvent.click(button("Marcar gol de Ana"))
  await screen.findByText(/1 lance para enviar/)

  Object.assign(api.handlers, { [ROUTES.match]: () => Response.json(playedFor(PLAYED_S + seconds)), [ROUTES.events]: () => new Promise(() => {}) })
  const before = api.writes().length
  fireEvent.click(button("Marcar gol de Caio"))
  await waitFor(() => expect(api.writes().length).toBeGreaterThan(before))
  expect(api.writes().at(-1)?.body).toMatchObject({ playedS: PLAYED_S + seconds })
})

test("asks the server for the time as soon as the clocks come apart on the screen", async () => {
  const api = await openMatch(playedFor(PLAYED_S), WITHOUT_ASSISTS)
  api.handlers[ROUTES.match] = () => Response.json(playedFor(PLAYED_S + 240))
  vi.advanceTimersByTime(1_000)
  vi.setSystemTime(Date.now() + 240_000)

  await showsPlayed(PLAYED_S + 240)
})
