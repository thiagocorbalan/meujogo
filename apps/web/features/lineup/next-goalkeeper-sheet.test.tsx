import { cleanup, fireEvent, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { expectChangeNotice, signInOnAnotherTab } from "../access/test-support"
import { SESSION as ACCOUNT } from "../group-shell/testing"
import { goalsOf } from "../sessions/test-support"
import { button, openNextLineup, PAIR, pass, PEOPLE, ROUTES, saveAs, tap, TEAMS } from "./next-lineup-testing"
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

test("offers the free goalkeepers, who waits and the line of the team that defends that goal", async () => {
  await open()
  await tap("Lado A")

  expect(screen.getByText("Sai Kim")).toBeDefined()
  expect(offered()).toEqual({ Goleiros: ["Rey"], "Times esperando": ["AnaTime Amarelo"], Linha: ["Caio", "Bia"] })
})

test.each([
  ["fixed", "Lado A", { side: "a" }, "Rey no gol do lado A."],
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
  expect(screen.getByText(text)).toBeDefined()
  expect(isOpen()).toBe(false)
  expect(api.follow).toHaveBeenCalledWith([red.id])
})

test("somebody of the line only goes to the goal with who takes their place", async () => {
  const api = await open()
  saveAs(api, ROUTES.goalkeeperChanges, api.session)
  await tap("Lado A")
  await tap(/Caio$/)
  expect(offered()).toEqual({ "Na fila": ["Gil"], "Times esperando": ["AnaTime Amarelo"] })
  expect(screen.queryByRole("button", { name: /^Ninguém/ })).toBeNull()
  await tap(/Gil$/)

  expect(api.writes()[0]?.body).toMatchObject({ inPlayerId: CAIO.id, replacementPlayerId: GIL.id })
})

test("an empty goal takes a guest of a team that waits, without anybody to leave it", async () => {
  const api = await open()
  saveAs(api, ROUTES.goalkeeperChanges, api.session)
  await tap("Lado B")
  await tap(/AnaTime Amarelo$/)

  expect(api.writes()[0]?.body).toMatchObject({ slot: { side: "b" }, inPlayerId: ANA.id })
  expect(api.writes()[0]?.body).not.toHaveProperty("outPlayerId")
})

test("a double tap changes once", async () => {
  const api = await open()
  api.handlers[ROUTES.goalkeeperChanges] = () => new Promise<Response>(() => {})
  await tap("Lado A")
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
  await tap("Lado A")
  await tap(/Rey$/)
  expect(isOpen()).toBe(true)
  saveAs(api, ROUTES.goalkeeperChanges, api.session)
  await tap(/Rey$/)

  const [first, second] = api.writes()
  expect(second?.body).toEqual(first?.body)
  expect(isOpen()).toBe(false)
})

test("sends nothing as who signed in on another tab from outside of the group", async () => {
  const api = await open()
  await tap("Lado A")
  await pass(500)
  vi.useRealTimers()
  await signInOnAnotherTab({ ...api, ...auth })
  api.handlers["GET /groups"] = () => Response.json({ groups: [] })
  fireEvent.click(button(/Rey$/))

  await expectChangeNotice("O goleiro não mudou.")
  expect(api.writes()).toEqual([])
})

test.each([
  ["without goalkeepers", { mode: "none" }],
  ["without two teams to play", { pair: null }],
] as const)("is not offered in a game %s", async (_, options) => {
  await openNextLineup(options)
  expect(button("Substituir jogador")).toBeDefined()
  expect(screen.queryByRole("button", { name: "Trocar goleiro" })).toBeNull()
})
