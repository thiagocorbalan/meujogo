import type { DrawPreviewRequest } from "@meujogo/shared"
import { Toaster } from "@meujogo/ui/components/ui/sonner"
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { AccessGate } from "../../../../../../../features/access/access-gate"
import { OTHER_SESSION } from "../../../../../../../features/access/test-support"
import { GroupShell } from "../../../../../../../features/group-shell/group-shell"
import { groupsAs, renderSignedIn, SESSION } from "../../../../../../../features/group-shell/testing"
import { FakeEventSource } from "../../../../../../../features/live/test-support"
import { SLUG, stubApi } from "../../../../../../../features/players/test-support"
import {
  identityOf,
  previewOf,
  sessionOf,
  SESSIONS_PATH,
  sessionTeamsOf,
  setupOf,
} from "../../../../../../../features/sessions/test-support"
import DrawPage from "./draw/page"
import SetupPage from "./setup/page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  usePathname: () => `/g/${navigation.slug}/sessions/${navigation.sessionId}`,
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const [ana, bia, caio, duda] = [identityOf("Ana"), identityOf("Bia"), identityOf("Caio"), identityOf("Duda")]
const taking = sessionOf()
const drawn = sessionOf({
  id: taking.id,
  status: "drawn",
  teams: sessionTeamsOf([ana], [bia], [caio, duda]),
  setup: setupOf(),
})
const PATH = `${SESSIONS_PATH}/${taking.id}`
const GET = `GET ${PATH}`
const PREVIEW = `POST ${PATH}/draw/preview`
const SIGNED_IN = { data: SESSION, error: null }
const NOBODY = { data: null, error: null }

const pill = (side: string, name: string) =>
  within(screen.getByRole("group", { name: side })).getByRole("button", { name })

const SCREENS = [
  {
    name: "the draw",
    Page: DrawPage,
    game: taking,
    save: "Salvar times",
    choose: () => {},
    expectChoice: () => expect(screen.getByText("Ana")).toBeDefined(),
  },
  {
    name: "the setup",
    Page: SetupPage,
    game: drawn,
    save: "Salvar preparo",
    choose: () => {
      fireEvent.click(pill("Time A", "Time Preto"))
      fireEvent.click(pill("Time B", "Time Vermelho"))
    },
    expectChoice: () => expect(pill("Time A", "Time Preto").getAttribute("aria-pressed")).toBe("true"),
  },
]

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

/** With something chosen and not saved, and the channel open. */
async function open({ Page, game, choose }: (typeof SCREENS)[number]) {
  const api = stubApi({
    [GET]: () => Response.json(game),
    [PREVIEW]: () => Response.json(previewOf([[ana, bia], [caio, duda]])),
    "GET /groups": () => Response.json({ groups: groupsAs("admin") }),
  })
  renderSignedIn(
    <>
      <AccessGate>
        <GroupShell>
          <Page />
        </GroupShell>
      </AccessGate>
      <Toaster />
    </>,
    { role: "admin" }
  )
  await pass(50)
  act(() => FakeEventSource.last.send("ready"))
  await pass(350)
  choose()
  await pass(50)
  return api
}

async function hearUpdate() {
  act(() => FakeEventSource.last.update({ changes: ["session", "attendance", "teams"] }))
  await pass(350)
}

async function loseChannel() {
  act(() => FakeEventSource.last.fail())
  await pass(2_050)
}

async function comeBackToTab() {
  // It bubbles, as the one of the browser: what is old on the screen is read again too.
  act(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })))
  await pass(50)
}

beforeEach(() => {
  vi.useFakeTimers()
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  Element.prototype.scrollIntoView = vi.fn()
  auth.getSession.mockResolvedValue(SIGNED_IN)
  navigation.slug = SLUG
  navigation.sessionId = taking.id
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe.each(SCREENS)("$name, with something not saved", (place) => {
  test.each([
    ["an update", hearUpdate],
    ["the end of the channel", loseChannel],
  ])("stays when %s finds the session over, and saving says why it cannot", async (_, happen) => {
    const api = await open(place)
    const callsBefore = [...api.reads(), ...api.writes()].length
    auth.getSession.mockResolvedValue(NOBODY)
    await happen()
    await pass(600_000)

    place.expectChoice()
    expect(navigation.replace).not.toHaveBeenCalled()
    expect(FakeEventSource.open).toHaveLength(0)
    expect(screen.queryByRole("alert")).toBeNull()
    expect([...api.reads(), ...api.writes()]).toHaveLength(callsBefore)

    fireEvent.click(screen.getByRole("button", { name: place.save }))
    await pass(50)
    expect(screen.getByRole("alert").textContent).toMatch(/^Sua sessão acabou\./)
    place.expectChoice()
  })

  test("is up to date again when the person comes back from signing in on another tab", async () => {
    const api = await open(place)
    auth.getSession.mockResolvedValue(NOBODY)
    await hearUpdate()
    auth.getSession.mockResolvedValue(SIGNED_IN)
    await comeBackToTab()
    expect(FakeEventSource.open).toHaveLength(1)
    const readsBefore = api.reads().filter(({ route }) => route === GET).length

    act(() => FakeEventSource.last.send("ready"))
    await pass(350)
    expect(api.reads().filter(({ route }) => route === GET).length).toBeGreaterThan(readsBefore)
    place.expectChoice()
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("goes away when an update finds another account", async () => {
    const api = await open(place)
    api.handlers["GET /groups"] = () => Response.json({ groups: [] })
    auth.getSession.mockResolvedValue(OTHER_SESSION)
    await hearUpdate()

    expect(screen.queryByRole("button", { name: place.save })).toBeNull()
    expect(screen.queryByText("Ana")).toBeNull()
    expect(navigation.replace).toHaveBeenCalledWith("/welcome")
    expect(FakeEventSource.open).toHaveLength(0)
  })
})

test("the teams of the draw are asked about once the person is signed in again", async () => {
  const api = await open(SCREENS[0]!)
  auth.getSession.mockResolvedValue(NOBODY)
  await hearUpdate()
  const before = api.writes().length
  auth.getSession.mockResolvedValue(SIGNED_IN)
  await comeBackToTab()
  act(() => FakeEventSource.last.send("ready"))
  await pass(350)
  // The check before this one was a moment ago.
  await pass(6_000)

  expect(api.writes().slice(before).map(({ body }) => (body as DrawPreviewRequest).keepTeams)).toEqual([true])
})
