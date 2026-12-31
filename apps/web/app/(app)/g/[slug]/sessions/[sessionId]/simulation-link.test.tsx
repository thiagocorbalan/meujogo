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
  ["preparing", true],
  ["in_progress", true],
  ["closed", false],
] as const)("the admin can simulate a match from a game that is %s: %s", async (status, canSimulate) => {
  stubApi({ [`GET ${SESSIONS_PATH}/${session.id}`]: () => Response.json({ ...session, status }) })
  renderInGroup(<Page />, "admin")
  await screen.findByText("Terça, 10/11")

  expect(screen.queryByRole("link", { name: "Simular uma partida" }) !== null).toBe(canSimulate)
})
