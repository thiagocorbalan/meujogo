import { IDBFactory, IDBIndex } from "fake-indexeddb"
import { cleanup, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { createDeviceCommandQueue } from "../adapters/device-command-queue"
import { idOf, matchWith, PLACE, PLAYERS, ROUTES, startMatch } from "./testing"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", PLACE.sessionId, "matches", PLACE.matchId],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

/** A goal of Ana that was marked before the app was closed. */
beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
  vi.stubGlobal("indexedDB", new IDBFactory())
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
  const command = { type: "goal", clientEventId: idOf(101), playedS: 60, seenPauses: [], playerId: PLAYERS.ANA.id, isPenalty: false } as const
  await createDeviceCommandQueue({ accountId: ACCOUNT.user.id, ...PLACE }).append({ command, givenAtMs: 0, givenAtWallMs: Date.now() })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const openOffline = () => {
  const api = startMatch(matchWith([]))
  api.handlers[ROUTES.events] = () => new Promise(() => {})
  return api
}

test("the first score on the screen already has what is on the device", async () => {
  openOffline()
  const first = await screen.findByLabelText(/^Time Amarelo \d/)

  expect(first.getAttribute("aria-label")).toBe("Time Amarelo 1, Time Vermelho 0")
})

test("when the device cannot be read, there is no score, and a new try brings it", async () => {
  const reading = vi.spyOn(IDBIndex.prototype, "getAll").mockImplementation(() => {
    throw new Error("broken")
  })
  openOffline()
  const retry = await screen.findByRole("button", { name: "Tentar de novo" })
  expect(screen.queryByLabelText(/^Time Amarelo \d/)).toBeNull()
  reading.mockRestore()
  retry.click()

  expect(await screen.findByLabelText("Time Amarelo 1, Time Vermelho 0")).toBeDefined()
})
