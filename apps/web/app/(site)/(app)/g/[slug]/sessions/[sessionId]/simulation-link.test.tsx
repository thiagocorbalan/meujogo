import type { Session } from "@meujogo/shared"
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import { currentOf, sessionOf, SESSIONS_PATH } from "../../../../../../../features/sessions/test-support"
import Page from "./page"

const session = sessionOf()

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: SLUG, sessionId: session.id }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSelectedLayoutSegments: () => ["sessions", session.id],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const CURRENT = `GET ${SESSIONS_PATH}/current`
const link = () => screen.queryByRole("link", { name: "Simular uma partida" })

/** The screen of a game while `current` is the one that the group has for now. */
async function open(status: Session["status"], current: () => Response) {
  const api = stubApi({ [`GET ${SESSIONS_PATH}/${session.id}`]: () => Response.json({ ...session, status }), [CURRENT]: current })
  renderInGroup(<Page />, "admin")
  await screen.findByText("Terça, 10/11")
  return api
}

test.each(["preparing", "drawn"] as const)("the admin can simulate a match from a game that is %s", async (status) => {
  await open(status, () => Response.json(currentOf({ session: { ...session, status } })))

  await waitFor(() => expect(link()).not.toBeNull())
})

test("not while another game of the group is played", async () => {
  const api = await open("preparing", () => Response.json(currentOf({ session: sessionOf({ status: "in_progress" }) })))
  await waitFor(() => expect(api.reads().map(({ route }) => route)).toContain(CURRENT))
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)))

  expect(link()).toBeNull()
})

test.each(["in_progress", "closed"] as const)("not from a game that is %s", async (status) => {
  const api = await open(status, () => Response.json(currentOf()))

  expect(link()).toBeNull()
  expect(api.reads().map(({ route }) => route)).not.toContain(CURRENT)
})

test("the second tap of a double one on what led here does not lead to another game", async () => {
  vi.useFakeTimers({ toFake: ["performance"] })
  stubApi({ [`GET ${SESSIONS_PATH}/${session.id}`]: () => Response.json({ ...session, status: "drawn" }) })
  renderInGroup(<Page />, "admin")
  const another = await screen.findByRole("link", { name: "Marcar outro jogo" })

  expect(fireEvent.click(another, { detail: 1 })).toBe(false)
})
