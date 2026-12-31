import { act, cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { expectChangeNotice, signInOnAnotherTab } from "../access/test-support"
import { SESSION as ACCOUNT } from "../group-shell/testing"
import { refusal, SLUG } from "../players/test-support"
import { attendanceQuery } from "../sessions/attendance-queries"
import { attendanceOf } from "../sessions/test-support"
import { button, changeSession, openNextLineup, pass, PEOPLE, readBefore, ROUTES, saveAs, tap, TEAMS } from "./next-lineup-testing"
import { offered } from "./testing"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSelectedLayoutSegments: () => ["sessions", "s", "next"],
}))
vi.mock("../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  vi.useFakeTimers()
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const { CAIO, BIA, GIL, DUDA, KIM, REY } = PEOPLE
const [yellow, red, black] = TEAMS
const isOpen = () => screen.queryByRole("dialog") !== null
const lostAnswer = () => Promise.reject(new TypeError("Failed to fetch"))

async function open() {
  const api = await openNextLineup()
  await tap("Substituir jogador")
  const teams = [yellow, { ...red, players: [BIA, GIL] }, black]
  return { ...api, changed: { ...api.session, teams } }
}

async function chooseGilForCaio() {
  await tap(/Caio$/)
  await tap(/Gil$/)
}

test("anybody of a team can leave, and a goalkeeper; who comes in is not of the same team", async () => {
  await open()
  expect(offered()).toEqual({
    "Time Amarelo": ["Ana"],
    "Time Vermelho": ["Caio", "Bia"],
    "Time Preto": ["Duda"],
    Goleiros: ["Kim", "Rey"],
  })
  await tap(/Caio$/)

  expect(offered()).toMatchObject({ "Times esperando": ["AnaTime Amarelo", "DudaTime Preto"] })
})

test("a change is always for good, so its type is not asked", async () => {
  const api = await open()
  saveAs(api, ROUTES.substitutions, api.changed)
  await chooseGilForCaio()
  expect(screen.queryByRole("group", { name: "Tipo" })).toBeNull()
  await tap("Cansaço")
  await tap("Substituir")

  expect(api.writes().map(({ body }) => body)).toEqual([
    { outPlayerId: CAIO.id, inPlayerId: GIL.id, reason: "fatigue", teamId: red.id },
  ])
  expect(screen.getByText("Gil entrou no lugar de Caio.")).toBeDefined()
  expect(isOpen()).toBe(false)
  expect(api.follow).toHaveBeenCalledWith([red.id, null])
  expect(api.follow.mock.results[0]?.value).toHaveBeenCalledTimes(1)
})

test("two teams trade a player, and both are followed", async () => {
  const api = await open()
  saveAs(api, ROUTES.substitutions, api.changed)
  await tap(/Caio$/)
  await tap(/DudaTime Preto$/)
  await tap("Substituir")

  expect(api.writes()[0]?.body).toMatchObject({ outPlayerId: CAIO.id, inPlayerId: DUDA.id })
  expect(api.follow).toHaveBeenCalledWith([red.id, black.id])
})

test("an injured goalkeeper leaves without a team and without anybody to come in", async () => {
  const api = await open()
  saveAs(api, ROUTES.substitutions, api.session)
  await tap(/Kim$/)
  expect(screen.getByText("Kim fica como lesionado daqui para a frente.")).toBeDefined()
  await tap("Substituir")

  expect(api.writes().map(({ body }) => body)).toEqual([{ outPlayerId: KIM.id, reason: "injury", teamId: null }])
  expect(screen.getByText("Kim se machucou.")).toBeDefined()
})

test("opened, has the focus on its question", async () => {
  await open()
  await pass(500)

  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Quem sai?" }))
})

test("a double tap changes once", async () => {
  const api = await open()
  api.handlers[ROUTES.substitutions] = () => new Promise<Response>(() => {})
  await chooseGilForCaio()
  await pass(500)
  const save = button("Substituir")
  fireEvent.click(save)
  fireEvent.click(save)
  await pass(50)

  expect(api.writes()).toHaveLength(1)
})

test("refused, tells why and says nothing as done", async () => {
  const api = await open()
  api.handlers[ROUTES.substitutions] = () => refusal(409, "player_not_available", "Essa pessoa não pode entrar agora.")
  await chooseGilForCaio()
  await tap("Substituir")

  expect(within(screen.getByRole("dialog")).getByText("Essa pessoa não pode entrar agora.")).toBeDefined()
  expect(screen.queryByText(/entrou no lugar/)).toBeNull()
})

test("saved without an answer, is told as done once the teams are read", async () => {
  const api = await open()
  saveAs(api, ROUTES.substitutions, api.changed, lostAnswer)
  await chooseGilForCaio()
  await tap("Substituir")
  await pass(50)

  expect(screen.getByText("Gil entrou no lugar de Caio.")).toBeDefined()
  expect(isOpen()).toBe(false)
})

test("tried again after a lost answer, is looked for before it is sent", async () => {
  const api = await open()
  api.handlers[ROUTES.substitutions] = lostAnswer
  await chooseGilForCaio()
  await tap("Substituir")
  expect(isOpen()).toBe(true)
  api.handlers[ROUTES.session] = () => Response.json(api.changed)
  await tap("Substituir")

  expect(api.writes()).toHaveLength(1)
  expect(screen.getByText("Gil entrou no lugar de Caio.")).toBeDefined()
})

test("refused because the lost try was saved meanwhile, is told as done", async () => {
  const api = await open()
  api.handlers[ROUTES.substitutions] = lostAnswer
  await chooseGilForCaio()
  await tap("Substituir")
  saveAs(api, ROUTES.substitutions, api.changed, () =>
    refusal(409, "player_not_available", "Essa pessoa não pode entrar agora.")
  )
  await tap("Substituir")

  expect(api.writes()).toHaveLength(2)
  expect(screen.getByText("Gil entrou no lugar de Caio.")).toBeDefined()
  expect(screen.queryByText("Essa pessoa não pode entrar agora.")).toBeNull()
  expect(isOpen()).toBe(false)
})

test("a lost change that shows up later is told as itself, and not as the one tried after it", async () => {
  const api = await open()
  api.handlers[ROUTES.substitutions] = lostAnswer
  await chooseGilForCaio()
  await tap("Substituir")
  await tap("Voltar")
  await tap("Voltar")
  await tap(/Duda$/)
  await tap(/Ivo$/)
  auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"))
  await tap("Substituir")
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
  await changeSession(api, { teams: api.changed.teams })

  expect(screen.getByText("Gil entrou no lugar de Caio.")).toBeDefined()
  expect(screen.queryByText("Ivo entrou no lugar de Duda.")).toBeNull()
  expect(isOpen()).toBe(true)
})

test("who went to another team meanwhile is asked to leave the one that the person saw, and it is asked again", async () => {
  const api = await open()
  await chooseGilForCaio()
  await changeSession(api, { teams: [yellow, { ...red, players: [BIA] }, { ...black, players: [DUDA, CAIO] }] })
  api.handlers[ROUTES.substitutions] = () => refusal(409, "player_not_available", "Essa pessoa não pode entrar agora.")
  await tap("Substituir")

  expect(api.writes()[0]?.body).toMatchObject({ outPlayerId: CAIO.id, teamId: red.id })
  const sheet = within(screen.getByRole("dialog", { name: "Quem sai?" }))
  expect(sheet.getByText("Essa pessoa não pode entrar agora.")).toBeDefined()
  expect(offered()).toMatchObject({ "Time Preto": ["Duda", "Caio"] })
})

test("a goalkeeper who went to a team meanwhile leaves that team when chosen again", async () => {
  const api = await open()
  saveAs(api, ROUTES.substitutions, api.changed)
  await tap(/Kim$/)
  api.handlers[ROUTES.attendance] = () =>
    Response.json(
      attendanceOf({ players: Object.values(PEOPLE).map((one) => (one.id === KIM.id ? { ...one, teamId: yellow.id } : one)) })
    )
  await act(() => api.queryClient.invalidateQueries({ queryKey: attendanceQuery(SLUG, api.session.id).queryKey }))
  await changeSession(api, { teams: [{ ...yellow, players: [...yellow.players, KIM] }, red, black] })
  await tap(/Kim$/)
  await tap(/Gil$/)
  await tap("Substituir")

  expect(api.writes()[0]?.body).toMatchObject({ outPlayerId: KIM.id, inPlayerId: GIL.id, teamId: yellow.id })
})

test("what changes while everybody is being read is not lost", async () => {
  const api = await openNextLineup()
  let answer: () => void = () => {}
  api.handlers[ROUTES.attendance] = () => new Promise<Response>((resolve) => {
    answer = () => resolve(Response.json(attendanceOf({ players: [KIM] })))
  })
  await tap("Substituir jogador")
  await act(() => api.queryClient.invalidateQueries({ queryKey: attendanceQuery(SLUG, api.session.id).queryKey }))
  api.handlers[ROUTES.attendance] = () => Response.json(attendanceOf({ players: [REY] }))
  answer()
  await pass(50)

  expect(offered()).toMatchObject({ Goleiros: ["Rey"] })
})

test("nobody is offered from what was read before the account is confirmed and they are read again", async () => {
  const api = await openNextLineup()
  await readBefore(api)
  auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"))
  const reads = api.reads().length
  await tap("Substituir jogador")
  const retry = () => tap("Tentar de novo")
  expect(screen.queryByRole("heading", { name: "Quem sai?" })).toBeNull()
  expect(api.reads()).toHaveLength(reads)

  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
  api.handlers[ROUTES.attendance] = () => refusal(400, "invalid", "Não deu para ler.")
  await retry()
  expect(screen.getByText("Não deu para ler.")).toBeDefined()
  const confirmed = auth.getSession.mock.calls.length
  await retry()
  expect(auth.getSession.mock.calls.length).toBeGreaterThan(confirmed)
})

test("reads nobody as who signed in on another tab from outside of the group", async () => {
  const api = await openNextLineup()
  vi.useRealTimers()
  await signInOnAnotherTab({ ...api, ...auth })
  api.handlers["GET /groups"] = () => Response.json({ groups: [] })
  fireEvent.click(button("Substituir jogador"))

  await expectChangeNotice("Ninguém foi substituído.")
  expect(api.reads().map(({ route }) => route)).not.toContain(ROUTES.attendance)
})

test("sends nothing as who signed in on another tab from outside of the group", async () => {
  const api = await open()
  await chooseGilForCaio()
  await pass(500)
  vi.useRealTimers()
  await signInOnAnotherTab({ ...api, ...auth })
  api.handlers["GET /groups"] = () => Response.json({ groups: [] })
  fireEvent.click(button("Substituir"))

  await expectChangeNotice("Ninguém foi substituído.")
  expect(api.writes()).toEqual([])
})
