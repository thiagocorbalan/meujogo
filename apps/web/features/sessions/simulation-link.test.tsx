import type { CurrentSessionResponse, GroupRole } from "@meujogo/shared"
import { QueryClientProvider, useQuery } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { createQueryClient } from "../../lib/query-client"
import { currentSessionQuery } from "./session-queries"
import { SimulationLink } from "./simulation-link"
import { currentOf, later, sessionOf } from "./test-support"

vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const SLUG = "bolinha"
const link = () => screen.queryByRole("link", { name: "Simular uma partida" })
const playing = currentOf({ session: sessionOf({ status: "in_progress" }) })

/** Shows up in the same render that has the answer. */
function Answered() {
  const { isFetchedAfterMount } = useQuery({ ...currentSessionQuery(SLUG), enabled: false })
  return isFetchedAfterMount ? <p>Answered</p> : null
}

/** `kept` is from before this screen, and already old. */
function show(role: GroupRole, kept?: CurrentSessionResponse) {
  const { response, answer } = later()
  const fetch = vi.fn(() => response)
  vi.stubGlobal("fetch", fetch)
  const client = createQueryClient()
  if (kept) client.setQueryData(currentSessionQuery(SLUG).queryKey, kept, { updatedAt: 1 })
  render(
    <QueryClientProvider client={client}>
      <SimulationLink group={{ slug: SLUG, role }} />
      <Answered />
    </QueryClientProvider>
  )
  const tell = async (current: CurrentSessionResponse) => {
    answer(Response.json(current))
    await screen.findByText("Answered")
  }
  return { fetch, tell }
}

test.each([
  ["no game", currentOf()],
  ["a game that is only scheduled", currentOf({ session: sessionOf() })],
  ["a game that is drawn", currentOf({ session: sessionOf({ status: "drawn" }) })],
])("leads the owner and the admin to the simulation with %s", async (_, current) => {
  for (const role of ["owner", "admin"] as const) {
    const { tell } = show(role)
    await tell(current)
    expect(link()?.getAttribute("href")).toBe("/g/bolinha/simulation")
    cleanup()
  }
})

test("is away while a game of the group is in progress", async () => {
  const { tell } = show("admin")
  await tell(playing)

  expect(link()).toBeNull()
})

test.each([
  ["nothing is known", undefined],
  ["only what was known before the screen opened", currentOf()],
])("does not show up before the answer: %s", async (_, kept) => {
  const { tell } = show("admin", kept)
  expect(link()).toBeNull()
  await tell(currentOf())

  expect(link()).not.toBeNull()
})

test.each(["moderator", "player"] as const)("is not for the %s, who does not even ask", (role) => {
  const { fetch } = show(role, currentOf())

  expect(link()).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
})
