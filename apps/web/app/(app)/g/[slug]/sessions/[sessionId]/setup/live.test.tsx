import { act, cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { Session, Setup } from "@meujogo/shared"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { FakeEventSource } from "../../../../../../../features/live/test-support"
import { renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import {
  identityOf,
  later,
  sessionOf,
  SESSIONS_PATH,
  sessionTeamsOf,
  setupOf,
} from "../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "setup"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const [ana, caio, enzo] = [identityOf("Ana"), identityOf("Caio"), identityOf("Enzo")]
const teams = sessionTeamsOf([ana], [caio], [enzo])
const [yellow, red, black] = teams.map(({ id }) => id) as [string, string, string]
const firstMatch = { teamAId: yellow, teamBId: red }
const base = sessionOf({ status: "drawn", teams })
const PATH = `${SESSIONS_PATH}/${base.id}`
const GET = `GET ${PATH}`
const SAVE = `PUT ${PATH}/setup`
const TEAMS_CHANGED = "Os times mudaram. Confira o preparo e salve de novo."

const gameOf = (setup: Partial<Setup> = {}, fields: Partial<Session> = {}): Session => ({
  ...base,
  config: { ...base.config, goalkeeperMode: "fixed" },
  setup: setupOf(setup),
  ...fields,
})
const noKeeper = {
  firstMatch,
  missingGoalkeepers: [
    { slot: { side: "a" as const }, fallbacks: { guestIds: [enzo.id], fieldPlayerIds: [], replacementIds: [] } },
  ],
}

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

async function open(game = gameOf()) {
  const api = stubApi({ [GET]: () => Response.json(game) })
  renderInGroup(<Page />, "admin")
  await pass(50)
  return api
}

/** Somebody else changed the game, and the screen had the time to read it. */
async function hear() {
  FakeEventSource.last.update({ changes: ["session", "attendance", "teams"] })
  await pass(300)
  await pass(50)
}

const button = (name: string) => screen.getByRole("button", { name })
const pills = (side: string) => within(screen.getByRole("group", { name: side })).getAllByRole("button")
const tapTeam = (side: string, name: string) => fireEvent.click(pills(side).find((pill) => pill.textContent === name)!)
const chosenIn = (side: string) =>
  pills(side).find((pill) => pill.getAttribute("aria-pressed") === "true")?.textContent
const vestRows = () => screen.getAllByRole("button", { name: /Trocar$/ }).map(({ textContent }) => textContent)

beforeEach(() => {
  vi.useFakeTimers()
  Element.prototype.scrollIntoView = vi.fn()
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = base.id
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

test("what was chosen and not saved stays, next to what somebody else saved", async () => {
  const api = await open()
  tapTeam("Time A", "Time Preto")
  tapTeam("Time B", "Time Vermelho")
  const blue = { name: "Time Azul", colorName: "Azul", colorHex: "#2F6FD6" }
  api.handlers[GET] = () =>
    Response.json(gameOf({ firstMatch }, { teams: teams.map((team) => (team.id === yellow ? { ...team, ...blue } : team)) }))
  await hear()

  expect(vestRows()).toEqual(["Time AzulTrocar", "Time VermelhoTrocar", "Time PretoTrocar"])
  expect([chosenIn("Time A"), chosenIn("Time B")]).toEqual(["Time Preto", "Time Vermelho"])
  expect(screen.queryByRole("alert")).toBeNull()
  expect(api.writes()).toEqual([])
})

test("a choice that names a team that left goes with it, and the notice says so", async () => {
  const api = await open()
  tapTeam("Time A", "Time Preto")
  api.handlers[GET] = () => Response.json(gameOf({}, { teams: teams.filter(({ id }) => id !== black) }))
  await hear()

  expect(screen.getByRole("alert").textContent).toBe(TEAMS_CHANGED)
  expect(chosenIn("Time A")).toBeUndefined()
})

test("the question about the empty goal stays in the step where the person is", async () => {
  const api = await open(gameOf(noKeeper))
  api.handlers[SAVE] = () => Response.json(gameOf(noKeeper))
  fireEvent.click(button("Salvar preparo"))
  await pass(50)
  fireEvent.click(screen.getByRole("button", { name: /^Goleiro convidado/ }))
  api.handlers[GET] = () =>
    Response.json(gameOf(noKeeper, { teams: sessionTeamsOf([ana], [caio], [{ ...enzo, name: "Enzo Gabriel" }]) }))
  await hear()

  const sheet = within(screen.getByRole("dialog", { name: "Quem vai para o gol?" }))
  expect(sheet.getByRole("button", { name: /Enzo Gabriel/ })).toBeDefined()
})

test("who saves reads nothing until the answer, and what they saved does not go back", async () => {
  const api = await open(gameOf({}, { config: { ...base.config, goalkeeperMode: "none" } }))
  tapTeam("Time A", "Time Preto")
  tapTeam("Time B", "Time Vermelho")
  const { response, answer } = later()
  api.handlers[SAVE] = () => response
  fireEvent.click(button("Salvar preparo"))
  const readsBefore = api.reads().length
  await hear()
  expect(api.reads()).toHaveLength(readsBefore)

  const saved = gameOf(
    { firstMatch: { teamAId: black, teamBId: red } },
    { config: { ...base.config, goalkeeperMode: "none" } }
  )
  const reading = later()
  api.handlers[GET] = () => reading.response
  answer(Response.json(saved))
  await pass(50)
  expect([chosenIn("Time A"), chosenIn("Time B")]).toEqual(["Time Preto", "Time Vermelho"])
  await pass(300)
  expect(api.reads().length).toBeGreaterThan(readsBefore)
  expect([chosenIn("Time A"), chosenIn("Time B")]).toEqual(["Time Preto", "Time Vermelho"])
  reading.answer(Response.json(saved))
  await pass(50)
  expect([chosenIn("Time A"), chosenIn("Time B")]).toEqual(["Time Preto", "Time Vermelho"])
})
