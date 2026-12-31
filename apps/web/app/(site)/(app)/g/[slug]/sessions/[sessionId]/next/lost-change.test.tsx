import type { NextMatch, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import {
  ana,
  black,
  caio,
  duda,
  gil,
  hear,
  pass,
  red,
  ROUTES,
  session,
  SETTLED_MS,
  tap,
  yellow,
} from "../../../../../../../../features/sessions/next-match-test-support"
import {
  attendanceOf,
  attendancePlayerOf,
  goalsOf,
  later,
  matchOf,
  nextMatchOf,
  playedMatchOf,
} from "../../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "next"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const kim = attendancePlayerOf({ name: "Kim", status: "confirmed", position: "goalkeeper" })
const players = [
  ...[ana, caio, duda].map(({ id, name }, index) =>
    attendancePlayerOf({ id, name, status: "confirmed", teamId: [yellow, red, black][index]!.id })
  ),
  attendancePlayerOf({ id: gil.id, name: "Gil", status: "queued", queuePosition: 1 }),
  kim,
]
const PATH = ROUTES.session.replace("GET ", "")
const SUBSTITUTIONS = `POST ${PATH}/substitutions`
const second = playedMatchOf({ id: matchOf().id, number: 2, status: "in_progress" })
const over = nextMatchOf({ step: null, suggestion: null, waitingTeams: [] })
const NOBODY = "Ninguém foi substituído."
const NO_ANSWER = "Ficamos sem resposta: confira se a substituição foi feita."

beforeEach(() => {
  vi.useFakeTimers()
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = session.id
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

type Api = ReturnType<typeof stubApi>

async function open(): Promise<Api> {
  const api = stubApi({
    [`${ROUTES.session}/attendance`]: () => Response.json(attendanceOf({ players })),
  })
  serve(api, nextMatchOf({ goals: goalsOf({ availableGoalkeepers: [kim] }) }))
  renderInGroup(<Page />, "admin")
  await pass(SETTLED_MS + 50)
  return api
}

function serve(api: Api, next: NextMatch, fields: Partial<Session> = {}) {
  api.handlers[ROUTES.next] = () => Response.json(next)
  api.handlers[ROUTES.session] = () => Response.json({ ...session, ...fields })
}

const startElsewhere = (api: Api) =>
  serve(api, { ...over, lastMatchId: second.id }, { matches: [playedMatchOf(), second] })
const matchStarted = () => refusal(409, "match_in_progress", "A partida já começou.")
const noAnswer = () => Promise.reject(new TypeError("Failed to fetch"))

async function choose(...names: (string | RegExp)[]) {
  for (const name of names) {
    await pass(SETTLED_MS)
    await tap(name)
  }
}

const substitute = () => choose("Substituir jogador", /Caio$/, /Gil$/, "Substituir")
const notices = () => [...document.querySelectorAll("[data-sonner-toast]")].map(({ textContent }) => textContent)

test.each([
  [["Substituir jogador", /Caio$/, /Gil$/, "Substituir"], "substitutions", NOBODY],
  [["Trocar goleiro", "Time Vermelho", /Kim$/], "goalkeeper-changes", "O goleiro não mudou."],
])("%j refused because the match started is told once, on the way to it", async (names, route, text) => {
  const api = await open()
  api.handlers[`POST ${PATH}/${route}`] = () => {
    startElsewhere(api)
    return matchStarted()
  }
  await choose(...names)
  await pass(300)

  expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/sessions/${session.id}/matches/${second.id}`)
  expect(notices()).toEqual([`A partida 2 já começou. ${text}`])
})

test("a refusal that the person read and closed is not told again", async () => {
  const api = await open()
  api.handlers[SUBSTITUTIONS] = () => refusal(409, "player_not_available", "Essa pessoa não pode entrar agora.")
  await substitute()
  await choose("Fechar")
  startElsewhere(api)
  await hear()

  expect(navigation.replace).toHaveBeenCalled()
  expect(notices()).toEqual([])
})

test("a change without an answer is not told as not saved when the session ends", async () => {
  const api = await open()
  api.handlers[SUBSTITUTIONS] = noAnswer
  await substitute()
  serve(api, over, { status: "closed" })
  await hear()

  expect(notices()).toEqual([`A sessão foi encerrada. ${NO_ANSWER}`])
})

test("a change without an answer stays in doubt when others are refused after it", async () => {
  const api = await open()
  api.handlers[SUBSTITUTIONS] = noAnswer
  await substitute()
  api.handlers[SUBSTITUTIONS] = () => refusal(409, "player_not_available", "Essa pessoa não pode entrar agora.")
  await choose("Cansaço", "Substituir")
  api.handlers[SUBSTITUTIONS] = () => {
    startElsewhere(api)
    return matchStarted()
  }
  await choose("Rodízio", "Substituir")
  await pass(300)

  expect(notices()).toEqual([`A partida 2 já começou. ${NO_ANSWER}`])
})

test("a refusal that arrives after the match opened takes the place of the notice of the exit", async () => {
  const api = await open()
  await choose("Trocar times")
  fireEvent.click(within(screen.getByRole("group", { name: "Time B" })).getByRole("button", { name: "Time Amarelo" }))
  await choose("Fechar")
  const { response, answer } = later()
  api.handlers[SUBSTITUTIONS] = () => response
  await substitute()
  startElsewhere(api)
  // The channel waits for the answer, and the person back on this tab does not.
  window.dispatchEvent(new Event("visibilitychange"))
  await pass(300)
  expect(notices()).toEqual(["A partida 2 já começou."])
  answer(matchStarted())
  await pass(300)

  expect(notices()).toEqual([`${NOBODY} A partida já começou.`])
})

test("a refusal is forgotten once there are no more matches to prepare", async () => {
  const api = await open()
  api.handlers[SUBSTITUTIONS] = () => {
    serve(api, nextMatchOf({ step: "limit_reached", suggestion: null, waitingTeams: [] }))
    return refusal(409, "player_not_available", "Essa pessoa não pode entrar agora.")
  }
  await substitute()
  await pass(300)
  expect(screen.queryByRole("dialog")).toBeNull()
  serve(api, over, { status: "closed" })
  await hear()

  expect(navigation.replace).toHaveBeenCalled()
  expect(notices()).toEqual([])
})
