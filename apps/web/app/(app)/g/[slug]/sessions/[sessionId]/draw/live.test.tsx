import { act, cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { Session } from "@meujogo/shared"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { FakeEventSource } from "../../../../../../../features/live/test-support"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import { identityOf, previewOf, sessionOf, SESSIONS_PATH, sessionTeamsOf } from "../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "draw"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const session = sessionOf()
const PATH = `${SESSIONS_PATH}/${session.id}`
const PREVIEW = `POST ${PATH}/draw/preview`
const CHANGED = "A presença ou os times mudaram. Sorteia de novo."

const [ana, bia, caio, duda] = [identityOf("Ana"), identityOf("Bia"), identityOf("Caio"), identityOf("Duda")]
const first = previewOf([[ana, bia], [caio, duda]])
const other = previewOf([[ana, caio], [bia, duda]], { attendanceVersion: "v2" })
const drawn = { status: "drawn" as const, teams: sessionTeamsOf([ana, bia], [caio, duda]) }

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

async function open(game: Partial<Session> = {}) {
  const api = stubApi({
    [`GET ${PATH}`]: () => Response.json({ ...session, ...game }),
    [PREVIEW]: () => Response.json(first),
  })
  renderInGroup(<Page />, "admin")
  await pass(50)
  return api
}

async function hear() {
  FakeEventSource.last.update({ changes: ["session", "attendance", "teams"] })
  await pass(300)
  await pass(50)
}

const rowsOf = (team: string) =>
  within(screen.getByRole("heading", { name: team, hidden: true }).closest("section")!)
    .getAllByText(/^(Ana|Bia|Caio|Duda)$/)
    .map(({ textContent }) => textContent)

beforeEach(() => {
  vi.useFakeTimers()
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = session.id
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

test("the screen has one channel of the session, which closes with it", async () => {
  await open()
  await hear()
  expect(FakeEventSource.opened.map(({ url }) => url)).toEqual([expect.stringContaining(`${PATH}/events`)])

  cleanup()
  expect(FakeEventSource.open).toHaveLength(0)
})

test("with teams still to save, what somebody else changed brings the notice, and saving closes", async () => {
  const api = await open()
  api.handlers[PREVIEW] = () => refusal(409, "attendance_changed", CHANGED)
  await hear()

  expect(screen.getByRole("alert").textContent).toBe(CHANGED)
  expect(screen.getByRole("button", { name: "Salvar times" }).getAttribute("aria-disabled")).toBe("true")
  expect(rowsOf("Time Amarelo")).toEqual(["Ana", "Bia"])
})

test("saved teams that somebody else changed show at once, without what was open over the old ones", async () => {
  const api = await open(drawn)
  fireEvent.click(screen.getByText("Ana").closest("button")!)
  await pass(50)
  expect(screen.getByRole("dialog", { name: "Mover Ana para" })).toBeDefined()
  api.handlers[`GET ${PATH}`] = () =>
    Response.json({ ...session, ...drawn, teams: sessionTeamsOf([ana, caio], [bia, duda]) })
  api.handlers[PREVIEW] = () => Response.json(other)
  await hear()

  expect(rowsOf("Time Amarelo")).toEqual(["Ana", "Caio"])
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(screen.queryByRole("alert")).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
})
