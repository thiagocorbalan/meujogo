import { act, cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { Session, Setup } from "@meujogo/shared"
import { OTHER_SESSION } from "../../../../../../../../features/access/test-support"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { FakeEventSource } from "../../../../../../../../features/live/test-support"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import {
  identityOf,
  later,
  sessionOf,
  SESSIONS_PATH,
  sessionTeamsOf,
  setupOf,
} from "../../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "setup"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const [ana, caio, enzo, gil] = [identityOf("Ana"), identityOf("Caio"), identityOf("Enzo"), identityOf("Gil")]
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

describe("a color that somebody else gave to another team", () => {
  const blue = { name: "Time Azul", colorName: "Azul", colorHex: "#2F6FD6" }
  const taken = (setup: Partial<Setup> = {}) =>
    gameOf(setup, { teams: teams.map((team) => (team.id === black ? { ...team, ...blue } : team)) })
  const row = (team: string) => screen.getByRole("button", { name: new RegExp(`^${team}\\s*Trocar$`) })

  async function chooseBlue(team: string) {
    fireEvent.click(row(team))
    await pass(50)
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Azul" }))
    await pass(50)
  }

  test("leaves the choice, and the row of the team says whose it is until another one", async () => {
    const api = await open()
    await chooseBlue("Time Amarelo")
    const focused = document.activeElement
    api.handlers[GET] = () => Response.json(taken())
    await hear()

    expect(vestRows()).toEqual(["Time AmareloTrocar", "Time VermelhoTrocar", "Time AzulTrocar"])
    expect(screen.getByRole("alert").textContent).toBe("Essa cor já é do Time Azul.")
    expect(row("Time Amarelo").getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id)
    expect(document.activeElement).toBe(focused)
    tapTeam("Time A", "Time Vermelho")
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("while it was being saved is told once", async () => {
    const api = await open(gameOf({ firstMatch }, { config: { ...base.config, goalkeeperMode: "none" } }))
    await chooseBlue("Time Amarelo")
    api.handlers[SAVE] = () => refusal(409, "vest_already_taken", "Essa cor já é do Time Azul.")
    api.handlers[GET] = () => Response.json(taken({ firstMatch }))
    fireEvent.click(button("Salvar preparo"))
    await pass(50)

    expect(screen.getAllByRole("alert").map(({ textContent }) => textContent)).toEqual(["Essa cor já é do Time Azul."])
  })
})

test("who was improvised here, and cannot be in the goal of the match that somebody else saved, leaves with the notice", async () => {
  const improvised = { slot: { side: "a" as const }, player: ana, replacement: gil, isImprovised: true }
  const api = await open(gameOf({ firstMatch, goalkeepers: [improvised] }))
  const keeper = () => screen.getByRole("combobox", { name: /^Esquerdo/ }).textContent
  const choose = async (name: string) => {
    fireEvent.click(screen.getByRole("combobox", { name: /^Esquerdo/ }))
    await pass(50)
    const option = screen.getByRole("option", { name })
    // Base UI only takes the click of a pointer that was over the option.
    fireEvent.pointerMove(option)
    fireEvent.mouseMove(option)
    fireEvent.click(option)
    await pass(50)
  }
  await choose("Sem goleiro")
  await choose("Ana")
  expect(keeper()).toBe("Ana")
  api.handlers[GET] = () => Response.json(gameOf({ firstMatch: { teamAId: black, teamBId: red } }))
  await hear()

  expect(keeper()).toBe("Sem goleiro")
  expect(screen.getByRole("alert").textContent).toBe(TEAMS_CHANGED)
  tapTeam("Time A", "Time Preto")
  expect(screen.queryByRole("alert")).toBeNull()
})

describe("with the question about the empty goal open, to start the match", () => {
  const drawnAgain = teams.map((team, index) => ({ ...team, id: `55555555-5555-4555-8555-00000000000${String(index)}` }))
  const emptyIn = (side: "a" | "b") => ({
    slot: { side },
    fallbacks: { guestIds: [], fieldPlayerIds: [], replacementIds: [] },
  })
  const bothEmpty = [emptyIn("a"), emptyIn("b")]

  async function openQuestion() {
    const api = await open(gameOf({ firstMatch, missingGoalkeepers: bothEmpty }))
    fireEvent.click(button("Começar a partida"))
    await pass(50)
    fireEvent.click(screen.getByRole("button", { name: /^Jogar assim/ }))
    await pass(50)
    expect(screen.getByRole("dialog", { name: "Time Vermelho está sem goleiro" })).toBeDefined()
    return api
  }

  test.each([
    ["another match", gameOf({ firstMatch: { teamAId: black, teamBId: red }, missingGoalkeepers: bothEmpty })],
    ["the same teams on the other sides", gameOf({ firstMatch: { teamAId: red, teamBId: yellow }, missingGoalkeepers: bothEmpty })],
    ["other teams", gameOf({}, { teams: drawnAgain })],
  ])("%s saved by somebody else closes it with the notice, and nothing starts", async (_, changed) => {
    const api = await openQuestion()
    api.handlers[GET] = () => Response.json(changed)
    await hear()

    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.getByRole("alert").textContent).toBe(TEAMS_CHANGED)
    expect(api.writes()).toEqual([])
  })

  test.each([
    ["another account", OTHER_SESSION, /^Outra conta entrou neste navegador\. A partida não começou\.$/, 0],
    ["nobody", { data: null, error: null }, /^Sua sessão acabou\./, 1],
  ])("the last answer starts nothing with %s signed in, and only that is told", async (_, login, told, alerts) => {
    const api = await openQuestion()
    const readsBefore = api.reads().filter(({ route }) => route === GET).length
    auth.getSession.mockResolvedValue(login)
    fireEvent.click(screen.getByRole("button", { name: /^Jogar assim/ }))
    await pass(50)

    expect(screen.getAllByText(told)).toHaveLength(1)
    expect(screen.queryAllByRole("alert")).toHaveLength(alerts)
    expect(screen.queryByText(TEAMS_CHANGED)).toBeNull()
    expect(api.reads().filter(({ route }) => route === GET)).toHaveLength(readsBefore)
    expect(api.writes()).toEqual([])
  })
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
  await pass(50)
  expect(api.writes()).toHaveLength(1)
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

test("a session closed elsewhere leads to its result", async () => {
  const api = await open()
  api.handlers[GET] = () => Response.json(gameOf({}, { status: "closed" }))
  await hear()

  expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/sessions/${base.id}`)
})
