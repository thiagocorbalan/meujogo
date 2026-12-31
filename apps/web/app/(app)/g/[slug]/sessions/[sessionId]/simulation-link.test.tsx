import { cleanup, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { renderInGroup, SLUG, stubApi } from "../../../../../../features/players/test-support"
import { sessionOf, SESSIONS_PATH } from "../../../../../../features/sessions/test-support"
import Page from "./page"

const session = sessionOf()

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: SLUG, sessionId: session.id }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSelectedLayoutSegments: () => ["sessions", session.id],
}))
vi.mock("../../../../../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test.each([
  ["admin", "preparing", true],
  ["owner", "in_progress", true],
  ["admin", "closed", false],
  ["moderator", "in_progress", false],
  ["player", "in_progress", false],
] as const)("the %s can simulate a match from a game that is %s: %s", async (role, status, canSimulate) => {
  stubApi({ [`GET ${SESSIONS_PATH}/${session.id}`]: () => Response.json({ ...session, status }) })
  renderInGroup(<Page />, role)
  await screen.findByText("Terça, 10/11")

  const link = screen.queryByRole("link", { name: "Simular uma partida" })
  expect(link?.getAttribute("href") ?? null).toBe(canSimulate ? `/g/${SLUG}/simulation` : null)
})
