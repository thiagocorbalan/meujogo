import type { NextMatch, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import { hear, pass, ROUTES, session, SETTLED_MS, tap } from "../../../../../../../../features/sessions/next-match-test-support"
import { later, nextMatchOf, playedMatchOf } from "../../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "next"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const MATCH = `/g/${SLUG}/sessions/${session.id}/matches/${playedMatchOf().id}`
const TIED = "Partida 1 empatada. Falta escolher quem fica."
const tiedSession: Session = { ...session, matches: [playedMatchOf({ status: "awaiting_tiebreak", score: { a: 0, b: 0 } })] }
const tiedNext: NextMatch = nextMatchOf({ step: "tiebreak", suggestion: null, waitingTeams: [], goals: null })

beforeEach(() => {
  vi.useFakeTimers()
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = session.id
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function open() {
  const api = stubApi({
    [ROUTES.session]: () => Response.json(session),
    [ROUTES.next]: () => Response.json(nextMatchOf()),
  })
  renderInGroup(<Page />, "admin")
  await pass(SETTLED_MS + 50)
  return api
}

async function swap() {
  await tap("Trocar times")
  fireEvent.click(within(screen.getByRole("group", { name: "Time B" })).getByRole("button", { name: "Time Amarelo" }))
  await tap("Fechar")
}

const notices = () => [...document.querySelectorAll("[data-sonner-toast]")].map(({ textContent }) => textContent)

test.each([
  ["the session", ROUTES.session, ROUTES.next],
  ["what comes next", ROUTES.next, ROUTES.session],
])("a draw that a correction made elsewhere leads to the choice, and tells what was lost, when %s is read first", async (_, first, last) => {
  const api = await open()
  await swap()
  const answers = { [ROUTES.session]: tiedSession, [ROUTES.next]: tiedNext }
  const { response, answer } = later()
  api.handlers[first] = () => Response.json(answers[first])
  api.handlers[last] = () => response
  await hear()
  expect(screen.queryByText(/A sugestão mudou/)).toBeNull()
  answer(Response.json(answers[last]))
  await pass(50)

  expect(navigation.replace.mock.calls).toEqual([[MATCH]])
  expect(notices()).toEqual([TIED])
  expect(api.writes()).toEqual([])
})

test("who had chosen nothing is led to the choice without a notice", async () => {
  const api = await open()
  api.handlers[ROUTES.session] = () => Response.json(tiedSession)
  api.handlers[ROUTES.next] = () => Response.json(tiedNext)
  await hear()

  expect(navigation.replace.mock.calls).toEqual([[MATCH]])
  expect(notices()).toEqual([])
})
