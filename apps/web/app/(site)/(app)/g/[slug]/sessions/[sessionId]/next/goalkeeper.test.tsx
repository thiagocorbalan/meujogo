import type { NextMatch } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import {
  ana,
  black,
  button,
  caio,
  hear,
  pass,
  red,
  ROUTES,
  session,
  SETTLED_MS,
  tap,
} from "../../../../../../../../features/sessions/next-match-test-support"
import { goalsOf, matchOf, missingGoalkeeperOf, nextMatchOf } from "../../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "next"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const START = "Começar a partida 2"
const CHANGE = ROUTES.start.replace("/matches", "/goalkeeper-changes")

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

const [sideA, sideB] = [{ side: "a" as const }, { side: "b" as const }]
const withAna = missingGoalkeeperOf(sideA, { guestIds: [ana.id] })
const emptyA = nextMatchOf({ missingGoalkeeperSlots: [sideA], goals: goalsOf({ missingGoalkeepers: [withAna] }) })
const filled = goalsOf({ goalkeepers: [{ slot: sideA, player: ana, replacement: null, isImprovised: true }] })
const question = (team: string) => screen.queryByRole("dialog", { name: `${team} está sem goleiro` })

async function open(next: NextMatch) {
  const api = stubApi({
    [ROUTES.session]: () => Response.json(session),
    [ROUTES.next]: () => Response.json(next),
    [ROUTES.start]: () => Response.json(matchOf()),
  })
  renderInGroup(<Page />, "moderator")
  await pass(SETTLED_MS + 50)
  return api
}

async function putAnaInGoal() {
  await tap(/^Goleiro convidado/)
  await tap(/Ana$/)
  await pass(50)
}

test("somebody put in the empty goal is saved for that pair, and then the match starts", async () => {
  const api = await open(emptyA)
  api.handlers[CHANGE] = () => {
    api.handlers[ROUTES.next] = () => Response.json(nextMatchOf({ goals: filled }))
    return Response.json(session)
  }
  await tap(START)
  await putAnaInGoal()

  expect(api.writes().map(({ route }) => route)).toEqual([CHANGE, ROUTES.start])
  expect(api.writes()[0]?.body).toMatchObject({
    slot: sideA,
    inPlayerId: ana.id,
    nextMatch: { teamAId: red.id, teamBId: black.id },
  })
})

test("with the other goal empty too, asks about it before the match starts", async () => {
  const both = goalsOf({ missingGoalkeepers: [withAna, missingGoalkeeperOf(sideB)] })
  const api = await open(nextMatchOf({ missingGoalkeeperSlots: [sideA, sideB], goals: both }))
  api.handlers[CHANGE] = () => {
    const goals = { ...filled, missingGoalkeepers: [missingGoalkeeperOf(sideB)] }
    api.handlers[ROUTES.next] = () => Response.json(nextMatchOf({ missingGoalkeeperSlots: [sideB], goals }))
    return Response.json(session)
  }
  await tap(START)
  await putAnaInGoal()

  expect(question("Time Preto")).not.toBeNull()
  expect(api.writes()).toHaveLength(1)
})

test("the goals are the ones of the teams that the person chose", async () => {
  const api = await open(nextMatchOf())
  const goals = goalsOf({ missingGoalkeepers: [missingGoalkeeperOf(sideB, { guestIds: [caio.id] })] })
  await tap("Trocar times")
  fireEvent.click(within(screen.getByRole("group", { name: "Time A" })).getByRole("button", { name: "Time Amarelo" }))
  await tap("Fechar")
  await pass(SETTLED_MS)
  api.handlers[ROUTES.next] = () => Response.json(nextMatchOf({ goals }))
  await tap(START)

  expect(question("Time Preto")).not.toBeNull()
  expect(button(/^Goleiro convidado/)).toBeDefined()
  expect(api.writes()).toEqual([])
})

test("refused, says why in the question and starts nothing", async () => {
  const api = await open(emptyA)
  api.handlers[CHANGE] = () => refusal(409, "player_not_available", "Essa pessoa não pode entrar agora.")
  await tap(START)
  await putAnaInGoal()

  expect(within(screen.getByRole("dialog")).getByText("Essa pessoa não pode entrar agora.")).toBeDefined()
  expect(api.writes()).toHaveLength(1)
})

test("saved without an answer, the question goes away and nothing is told as failed", async () => {
  const api = await open(emptyA)
  api.handlers[CHANGE] = () => {
    api.handlers[ROUTES.next] = () => Response.json(nextMatchOf({ goals: filled }))
    return Promise.reject(new TypeError("Failed to fetch"))
  }
  await tap(START)
  await putAnaInGoal()

  expect(screen.queryByRole("dialog")).toBeNull()
  expect(screen.queryByText(/conexão/)).toBeNull()
})

test("the same person put again in a goal that was emptied since a lost answer is another change", async () => {
  const api = await open(emptyA)
  api.handlers[CHANGE] = () => {
    api.handlers[ROUTES.next] = () => Response.json(nextMatchOf({ goals: filled }))
    return Promise.reject(new TypeError("Failed to fetch"))
  }
  await tap(START)
  await putAnaInGoal()
  api.handlers[ROUTES.next] = () => Response.json(emptyA)
  await hear()
  await pass(SETTLED_MS)
  await tap(START)
  await putAnaInGoal()

  const ids = api.writes().map(({ body }) => (body as { clientEventId: string }).clientEventId)
  expect(ids).toHaveLength(2)
  expect(new Set(ids).size).toBe(2)
})
