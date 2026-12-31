import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { button, changeElsewhere, ENDED, matchWith, openMatch, PLACE, SESSION, type OpenedMatch } from "./testing"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", PLACE.sessionId, "matches", PLACE.matchId],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

const RESULT = `/g/${PLACE.slug}/sessions/${PLACE.sessionId}`
const closed = { ...SESSION, status: "closed" as const }
const ended = matchWith([], ENDED)

beforeEach(() => {
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function closeElsewhere(api: OpenedMatch) {
  api.has.session = closed
  await changeElsewhere(api, ended)
}

test("a session closed elsewhere leads from its match to the result, and not to a next match", async () => {
  const api = await openMatch(matchWith([]))
  await closeElsewhere(api)

  await waitFor(() => expect(navigation.replace).toHaveBeenCalled())
  expect(navigation.replace.mock.calls).toEqual([[RESULT]])
})

test("whoever was adding a goal is told that it was not saved", async () => {
  const api = await openMatch(ended)
  fireEvent.click(button("Adicionar gol esquecido"))
  await screen.findByRole("dialog")
  await closeElsewhere(api)

  await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith(RESULT))
  expect(await screen.findByText("A sessão foi encerrada. O que você escolheu não foi salvo.")).toBeDefined()
})

test("a match of a session that was already closed can still be read", async () => {
  await openMatch(ended, { session: closed })

  expect(navigation.replace).not.toHaveBeenCalled()
})
