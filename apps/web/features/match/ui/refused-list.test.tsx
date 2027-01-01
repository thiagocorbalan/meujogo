import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { ACCESS_QUERY_KEY } from "../../../lib/query-client"
import { settle, signInOnAnotherTab } from "../../access/test-support"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { offered } from "../../lineup/testing"
import { refusal } from "../../players/test-support"
import { attendanceQuery } from "../../sessions/attendance-queries"
import { attendanceOf } from "../../sessions/test-support"
import { choose, loseConnection, openHeld, openLineup, openMenu, OUTSIDE, readList, tap } from "./lineup-testing"
import { button, PLACE, ROUTES } from "./testing"

const { GIL, IVO } = OUTSIDE
const { attendance } = ROUTES
const LOADING = { name: "Carregando os jogadores" }
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", PLACE.sessionId, "matches", PLACE.matchId],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

type Api = Awaited<ReturnType<typeof openLineup>>
type Action = Parameters<typeof choose>[0]
const unanswered = () => new Promise<never>(() => {})
const heading = (name: string) => screen.queryByRole("heading", { name })

async function open(action: Action) {
  await openMenu()
  fireEvent.click(screen.getByRole("menuitem", { name: action }))
}

async function close() {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" })
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
}

/** From now on nobody answers, so what shows up is what was kept. */
function holdEverything({ handlers }: Api) {
  auth.getSession.mockImplementation(unanswered)
  handlers[attendance] = unanswered
}

async function expectNoList(action: Action) {
  await open(action)
  await screen.findByRole("status", LOADING)
  expect(heading("Quem sai?")).toBeNull()
  expect(heading("Quem vai para o gol?")).toBeNull()
}

test.each<[number, string, Action]>([
  [401, "unauthenticated", "Substituir jogador"],
  [403, "forbidden", "Substituir jogador"],
  [404, "not_found", "Substituir jogador"],
  [403, "forbidden", "Trocar goleiro"],
])("after a %s (%s) in the sheet, the list is not there when it opens again: %s", async (status, code, action) => {
  const api = await openHeld(action)
  auth.getSession.mockImplementation(unanswered)
  api.answer(refusal(status, code, "Não pode."))
  await waitFor(() => expect(screen.queryByRole("dialog")?.textContent).toMatch(/Não pode|sessão acabou/))
  await close()
  holdEverything(api)

  await expectNoList(action)
})

test("a list refused with the sheet closed is not there when it opens", async () => {
  const api = await openLineup()
  await readList(api)
  api.handlers[attendance] = () => refusal(403, "forbidden", "Não pode.")
  await readList(api)
  holdEverything(api)

  await expectNoList("Substituir jogador")
})

test("the list of who was signed in before is not there, nor what the API gives to the other account", async () => {
  const api = await openLineup()
  await readList(api)
  await signInOnAnotherTab({ ...api, getSession: auth.getSession })
  api.handlers["GET /groups"] = unanswered
  await open("Substituir jogador")
  await screen.findByRole("status", LOADING)
  await close()
  api.queryClient.setQueryDefaults(ACCESS_QUERY_KEY, { retryDelay: 0 })
  api.handlers["GET /groups"] = () => new Response("", { status: 503 })
  await act(() => api.queryClient.refetchQueries({ queryKey: ACCESS_QUERY_KEY }))
  await readList(api)
  holdEverything(api)

  await expectNoList("Substituir jogador")
})

test("a read that was on its way when another account was seen does not bring the list back", async () => {
  const api = await openLineup()
  await readList(api)
  await signInOnAnotherTab({ ...api, getSession: auth.getSession })
  api.handlers["GET /groups"] = unanswered
  let answer: (response: Response) => void = () => {}
  api.handlers[attendance] = () => new Promise<Response>((resolve) => (answer = resolve))
  void api.queryClient.refetchQueries(attendanceQuery(PLACE.slug, PLACE.sessionId))
  await open("Substituir jogador")
  await screen.findByRole("status", LOADING)
  answer(Response.json(attendanceOf({ players: [GIL] })))
  await act(settle)

  expect(heading("Quem sai?")).toBeNull()
})

test("once the API gives it again, the list is there also without network", async () => {
  const api = await openLineup()
  await readList(api)
  const give = api.handlers[attendance]!
  api.handlers[attendance] = () => refusal(403, "forbidden", "Não pode.")
  await readList(api)
  api.handlers[attendance] = give
  await loseConnection(api, auth.getSession)

  await choose("Substituir jogador")
  expect(heading("Quem sai?")).toBeDefined()
})

test("somebody who already came in stays on the field", async () => {
  const api = await openLineup()
  await choose("Substituir jogador")
  tap(/Ana$/)
  tap(/Gil$/)
  tap("Cansaço")
  tap("Temporária")
  tap("Substituir")
  await screen.findByRole("button", { name: "Marcar gol de Gil" })
  api.handlers[attendance] = () => refusal(403, "forbidden", "Não pode.")
  await readList(api)
  await act(settle)

  expect(button("Marcar gol de Gil")).toBeDefined()
})

test("trying again with somebody chosen goes on with the list that arrives", async () => {
  const api = await openHeld("Substituir jogador")
  tap(/Ana$/)
  api.answer(refusal(403, "forbidden", "Não pode."))
  const retry = await screen.findByRole("button", { name: "Tentar de novo" })
  expect(heading("Quem entra?")).toBeNull()
  api.handlers[attendance] = () => Response.json(attendanceOf({ players: [GIL] }))
  fireEvent.click(retry)

  await screen.findByRole("heading", { name: "Quem entra?" })
  expect(offered()).toEqual({ "Na fila": ["Gil"] })
})

test("trying again asks again who comes in when that person is not in the list that arrives", async () => {
  const api = await openHeld("Substituir jogador")
  tap(/Ana$/)
  tap(/Gil$/)
  expect(button("Substituir")).toBeDefined()
  api.answer(refusal(403, "forbidden", "Não pode."))
  const retry = await screen.findByRole("button", { name: "Tentar de novo" })
  api.handlers[attendance] = () => Response.json(attendanceOf({ players: [IVO] }))
  fireEvent.click(retry)

  await screen.findByRole("heading", { name: "Quem entra?" })
  expect(screen.getByText("Sai Ana")).toBeDefined()
  expect(Object.values(offered()).flat()).toEqual(["Ivo"])
})

test.each<[string, (api: Api, turn: Promise<void>) => void]>([
  ["cannot be reached", ({ handlers }, turn) => void (handlers[attendance] = () => turn.then(() => Promise.reject(new TypeError("Failed to fetch"))))],
  ["is out of service", ({ handlers }, turn) => void (handlers[attendance] = () => turn.then(() => new Response("", { status: 503 })))],
  ["fails to say who is signed in", (_, turn) => void auth.getSession.mockImplementation(() => turn.then(() => ({ data: null, error: { status: 502 } })))],
])("a refused list does not come back by trying again while the API %s", async (_, fail) => {
  const api = await openHeld("Substituir jogador")
  api.answer(refusal(403, "forbidden", "Não pode."))
  const retry = await screen.findByRole("button", { name: "Tentar de novo" })
  let goOn = () => {}
  fail(api, new Promise((resolve) => (goOn = resolve)))
  fireEvent.click(retry)
  await screen.findByRole("status", LOADING)
  expect(heading("Quem sai?")).toBeNull()
  await act(async () => goOn())
  await waitFor(() => expect(screen.queryByRole("status", LOADING)).toBeNull())

  expect(heading("Quem sai?")).toBeNull()
  expect(button("Tentar de novo")).toBeDefined()
})
