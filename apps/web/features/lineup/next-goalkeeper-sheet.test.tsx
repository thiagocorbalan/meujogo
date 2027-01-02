import { act, cleanup, fireEvent, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { expectOnlyChangeNotice, signInOnAnotherTab } from "../access/test-support"
import { SESSION as ACCOUNT } from "../group-shell/testing"
import { refusal, SLUG } from "../players/test-support"
import { nextMatchKey } from "../sessions/session-queries"
import { goalsOf, nextMatchOf } from "../sessions/test-support"
import { button, changeSession, openNextLineup, PAIR, pass, PEOPLE, readBefore, ROUTES, saveAs, tap, TEAMS } from "./next-lineup-testing"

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

const { ANA, CAIO, GIL, KIM, REY } = PEOPLE
const [, red] = TEAMS
const inGoal = (player = KIM) => ({ slot: { side: "a" as const }, player, replacement: null, isImprovised: false })
const kimInGoal = goalsOf({ goalkeepers: [inGoal()], availableGoalkeepers: [REY] })
const isOpen = () => screen.queryByRole("dialog") !== null

async function open(options: Parameters<typeof openNextLineup>[0] = { goals: kimInGoal }) {
  const api = await openNextLineup(options)
  await tap("Trocar goleiro")
  return api
}

test.each([
  ["fixed", "Lado esquerdo", { side: "a" }, "Rey no gol do lado esquerdo."],
  ["per_team", "Time Vermelho", { teamId: red.id }, "Rey no gol do Time Vermelho."],
] as const)("with goalkeepers %s, changes who is in the goal for the two teams about to play", async (mode, goal, slot, text) => {
  const goals = goalsOf({ goalkeepers: [{ ...inGoal(), slot }], availableGoalkeepers: [REY] })
  const api = await open({ mode, goals })
  saveAs(api, ROUTES.goalkeeperChanges, api.session)
  await tap(goal)
  await tap(/Rey$/)

  expect(api.writes().map(({ body }) => body)).toEqual([
    { clientEventId: expect.any(String) as string, slot, outPlayerId: KIM.id, inPlayerId: REY.id, nextMatch: PAIR },
  ])
  expect(api.writes().map(({ sender }) => sender)).toEqual([ACCOUNT.user.id])
  expect(screen.getByText(text)).toBeDefined()
  expect(isOpen()).toBe(false)
  expect(api.follow).toHaveBeenCalledWith([red.id])
})

test("somebody of the line only goes to the goal with who takes their place", async () => {
  const api = await open()
  saveAs(api, ROUTES.goalkeeperChanges, api.session)
  await tap("Lado esquerdo")
  await tap(/Caio$/)
  expect(screen.queryByRole("button", { name: /^Ninguém/ })).toBeNull()
  await tap(/Gil$/)

  expect(api.writes()[0]?.body).toMatchObject({ inPlayerId: CAIO.id, replacementPlayerId: GIL.id })
})

test("an empty goal takes a guest of a team that waits, without anybody to leave it", async () => {
  const api = await open()
  saveAs(api, ROUTES.goalkeeperChanges, api.session)
  await tap("Lado direito")
  await tap(/AnaTime Amarelo$/)

  expect(api.writes()[0]?.body).toMatchObject({ slot: { side: "b" }, inPlayerId: ANA.id })
  expect(api.writes()[0]?.body).not.toHaveProperty("outPlayerId")
})

test("opened, has the focus on its question", async () => {
  await open()
  await pass(500)

  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Quem vai para o gol?" }))
})

test("a double tap changes once", async () => {
  const api = await open()
  api.handlers[ROUTES.goalkeeperChanges] = () => new Promise<Response>(() => {})
  await tap("Lado esquerdo")
  await pass(500)
  const row = button(/Rey$/)
  fireEvent.click(row)
  fireEvent.click(row)
  await pass(50)

  expect(api.writes()).toHaveLength(1)
})

test("tried again after a lost answer, is the same change to the API", async () => {
  const api = await open()
  api.handlers[ROUTES.goalkeeperChanges] = () => Promise.reject(new TypeError("Failed to fetch"))
  await tap("Lado esquerdo")
  await tap(/Rey$/)
  expect(isOpen()).toBe(true)
  saveAs(api, ROUTES.goalkeeperChanges, api.session)
  await tap(/Rey$/)

  const [first, second] = api.writes()
  expect(second?.body).toEqual(first?.body)
  expect(isOpen()).toBe(false)
})

test("changed on another device meanwhile, takes out only who the person saw, and asks again", async () => {
  const api = await open()
  await tap("Lado esquerdo")
  const goals = goalsOf({ goalkeepers: [inGoal(REY)], availableGoalkeepers: [KIM] })
  api.handlers[ROUTES.next] = () => Response.json(nextMatchOf({ goals }))
  await act(() => api.queryClient.invalidateQueries({ queryKey: nextMatchKey(SLUG, api.session.id) }))
  await pass(50)
  api.handlers[ROUTES.goalkeeperChanges] = () =>
    refusal(409, "second_goalkeeper", "Esse time já tem goleiro. Use Trocar goleiro.")
  await tap(/AnaTime Amarelo$/)

  expect(api.writes()[0]?.body).toMatchObject({ outPlayerId: KIM.id, inPlayerId: ANA.id })
  expect(screen.getByText("O goleiro mudou. Confira e escolha de novo.")).toBeDefined()
  await tap("Lado esquerdo")
  expect(screen.getByText("Sai Rey")).toBeDefined()
})

test("saved after the sheet is gone, is told all the same", async () => {
  const api = await open()
  let answer: () => void = () => {}
  api.handlers[ROUTES.goalkeeperChanges] = () =>
    new Promise<Response>((resolve) => (answer = () => resolve(Response.json(api.session))))
  await tap("Lado esquerdo")
  await tap(/Rey$/)
  await changeSession(api, { config: { ...api.session.config, goalkeeperMode: "none" } })
  expect(isOpen()).toBe(false)
  answer()
  await pass(50)

  expect(screen.getByText("Rey no gol do lado esquerdo.")).toBeDefined()
  expect(api.endWrite).toHaveBeenCalledTimes(1)
})

test("does not close while it is being saved, even with other teams about to play, and tells the refusal", async () => {
  const api = await open()
  let answer: () => void = () => {}
  api.handlers[ROUTES.goalkeeperChanges] = () =>
    new Promise<Response>((resolve) => (answer = () => resolve(refusal(409, "slot_taken", "Esse gol já tem goleiro."))))
  await tap("Lado esquerdo")
  await tap(/Rey$/)
  let read: () => void = () => {}
  api.handlers[ROUTES.next] = () =>
    new Promise<Response>((resolve) => (read = () => resolve(Response.json(nextMatchOf({ goals: kimInGoal })))))
  await api.changePair({ teamAId: TEAMS[0].id, teamBId: red.id })
  expect(screen.getByRole("status", { name: "Carregando os jogadores" })).toBeDefined()
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
  await pass(500)
  expect(isOpen()).toBe(true)

  read()
  answer()
  await pass(50)
  expect(screen.getByText("Esse gol já tem goleiro.")).toBeDefined()
})

test("tried again and gone, an answer that never came is not told as nothing changed", async () => {
  const api = await open()
  api.handlers[ROUTES.goalkeeperChanges] = () => Promise.reject(new TypeError("Failed to fetch"))
  await tap("Lado esquerdo")
  await tap(/Rey$/)
  let fail: () => void = () => {}
  auth.getSession.mockImplementation(
    () => new Promise((_, reject) => (fail = () => reject(new TypeError("Failed to fetch"))))
  )
  await tap(/Rey$/)
  await changeSession(api, { config: { ...api.session.config, goalkeeperMode: "none" } })
  fail()
  await pass(50)

  expect(screen.getByText("Ficamos sem resposta: confira se o goleiro mudou.")).toBeDefined()
  expect(screen.queryByText(/^O goleiro não mudou/)).toBeNull()
})

test.each([
  ["refused", () => refusal(409, "slot_taken", "Esse gol já tem goleiro."), "O goleiro não mudou. Esse gol já tem goleiro."],
  ["lost", () => Promise.reject(new TypeError("Failed to fetch")), "Ficamos sem resposta: confira se o goleiro mudou."],
])("%s after the sheet is gone, is told all the same", async (_, answerWith, text) => {
  const api = await open()
  let answer: () => void = () => {}
  api.handlers[ROUTES.goalkeeperChanges] = () =>
    new Promise<Response>((resolve) => (answer = () => resolve(answerWith())))
  await tap("Lado esquerdo")
  await tap(/Rey$/)
  await changeSession(api, { config: { ...api.session.config, goalkeeperMode: "none" } })
  answer()
  await pass(50)

  expect(screen.getByText(text)).toBeDefined()
})

test("reads nothing before the account is confirmed, even with everybody read before", async () => {
  const api = await openNextLineup({ goals: kimInGoal })
  await readBefore(api)
  auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"))
  const reads = api.reads().length
  await tap("Trocar goleiro")

  expect(api.reads()).toHaveLength(reads)
  expect(button("Tentar de novo")).toBeDefined()
})

test("sends nothing as who signed in on another tab from outside of the group", async () => {
  const api = await open()
  await tap("Lado esquerdo")
  await signInOnAnotherTab({ ...api, ...auth })
  api.handlers["GET /groups"] = () => Response.json({ groups: [] })
  await tap(/Rey$/)

  expectOnlyChangeNotice("O goleiro não mudou.")
  expect(api.writes()).toEqual([])
})

test("tells that another account signed in between the check and the write, which the API refuses", async () => {
  const api = await open()
  await tap("Lado esquerdo")
  await signInOnAnotherTab({ ...api, ...auth })
  auth.getSession.mockResolvedValueOnce({ data: ACCOUNT, error: null })
  api.handlers[ROUTES.goalkeeperChanges] = () => refusal(409, "sender_changed", "Outra conta entrou.")
  await tap(/Rey$/)

  expectOnlyChangeNotice("O goleiro não mudou.")
  expect(api.writes().map(({ sender }) => sender)).toEqual([ACCOUNT.user.id])
})

test("can be tried again when the account that asked is back after the API refused it for being of another one", async () => {
  const api = await open()
  await tap("Lado esquerdo")
  api.handlers[ROUTES.goalkeeperChanges] = () => refusal(409, "sender_changed", "Outra conta entrou.")
  await tap(/Rey$/)

  expect(screen.getByRole("alert").textContent).toContain("Não deu para salvar. Tenta de novo.")
  expect(screen.queryByText(/Ficamos sem resposta|Outra conta/)).toBeNull()
})

test.each([
  ["without goalkeepers", { mode: "none" }],
  ["without two teams to play", { pair: null }],
] as const)("is not offered in a game %s", async (_, options) => {
  await openNextLineup(options)
  expect(button("Substituir jogador")).toBeDefined()
  expect(screen.queryByRole("button", { name: "Trocar goleiro" })).toBeNull()
})
