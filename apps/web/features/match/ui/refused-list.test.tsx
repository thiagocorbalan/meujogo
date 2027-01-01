import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { refusal } from "../../players/test-support"
import { openHeld, type openLineup } from "./lineup-testing"
import { button, PLACE, ROUTES } from "./testing"

const { attendance } = ROUTES
const LOADING = { name: "Carregando os jogadores" }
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
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

type Api = Awaited<ReturnType<typeof openLineup>>
const heading = (name: string) => screen.queryByRole("heading", { name })

test.each<[string, (api: Api, turn: Promise<void>) => void]>([
  ["cannot be reached", ({ handlers }, turn) => void (handlers[attendance] = () => turn.then(() => Promise.reject(new TypeError("Failed to fetch"))))],
  ["is out of service", ({ handlers }, turn) => void (handlers[attendance] = () => turn.then(() => new Response("", { status: 503 })))],
  ["fails to say who is signed in", (_, turn) => void auth.getSession.mockImplementation(() => turn.then(() => ({ data: null, error: { status: 502 } })))],
])("a refused list does not come back by trying again while the API %s", async (_, fail) => {
  const api = await openHeld("Substituir jogador")
  api.answer(refusal(403, "forbidden", "Não pode."))
  const retry = await screen.findByRole("button", { name: "Tentar de novo" })
  let goOn = () => {}
  fail(api, new Promise((resolve) => (goOn = resolve)))
  fireEvent.click(retry)
  await screen.findByRole("status", LOADING)
  expect(heading("Quem sai?")).toBeNull()
  await act(async () => goOn())
  await waitFor(() => expect(screen.queryByRole("status", LOADING)).toBeNull())

  expect(heading("Quem sai?")).toBeNull()
  expect(button("Tentar de novo")).toBeDefined()
})
