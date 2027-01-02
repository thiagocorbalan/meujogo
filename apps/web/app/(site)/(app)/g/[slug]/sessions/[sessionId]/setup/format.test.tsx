import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { GroupRole, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { closeTab } from "../../../../../../../../features/navigation/test-support"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import { identityOf, matchOf, sessionOf, SESSIONS_PATH, sessionTeamsOf, setupOf } from "../../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "setup"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const three = sessionTeamsOf([identityOf("Ana")], [identityOf("Caio")], [identityOf("Enzo")])
const two = three.slice(0, 2)
const drawnAgain = three.map((team, index) => ({ ...team, id: `66666666-6666-4666-8666-00000000000${String(index)}` }))
const base = sessionOf({ status: "drawn", teams: two })
const PATH = `${SESSIONS_PATH}/${base.id}`
const GET = `GET ${PATH}`
const SAVE = `PUT ${PATH}/setup`
const TEAMS_CHANGED = "Os times mudaram. Confira o preparo e salve de novo."
const firstMatch = { teamAId: two[0]!.id, teamBId: two[1]!.id }

const gameOf = (fields: Partial<Session> = {}): Session => ({
  ...base,
  config: { ...base.config, goalkeeperMode: "none", sessionDurationMin: 90 },
  setup: setupOf({ firstMatch }),
  ...fields,
})
const single = gameOf({ matchFormat: "single", plannedMatches: 1 })

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = base.id
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function open(game = gameOf(), role: GroupRole = "admin") {
  const api = stubApi({ [GET]: () => Response.json(game) })
  const queryClient = renderInGroup(<Page />, role)
  await screen.findByRole("heading", { name: "Coletes de hoje" })
  return { ...api, queryClient }
}

const field = () => screen.queryByRole("group", { name: "Formato" })
const options = () =>
  within(field()!)
    .getAllByRole("button")
    .map((pill) => `${pill.textContent}${pill.getAttribute("aria-pressed") === "true" ? " *" : ""}`)
const description = () => document.getElementById(field()!.getAttribute("aria-describedby")!)?.textContent
const choose = (name: string) => fireEvent.click(within(field()!).getByRole("button", { name }))
const save = () => fireEvent.click(screen.getByRole("button", { name: "Salvar preparo" }))

describe("with two teams", () => {
  test.each(["admin", "moderator"] as const)("the %s chooses, saves, and finds it saved", async (role) => {
    const api = await open(gameOf(), role)
    expect(options()).toEqual(["Partidas curtas *", "Uma partida só"])
    expect(description()).toBe("6 partidas de 10 min.")
    expect(screen.getByText("A cor, os goleiros e o formato travam quando a partida começar.")).toBeDefined()

    choose("Uma partida só")
    expect(description()).toBe("1 partida de 90 min.")
    expect(closeTab()).toBe(true)
    api.handlers[SAVE] = () => Response.json(single)
    save()
    await screen.findByText("Preparo salvo.")

    expect(api.writes().at(-1)?.body).toMatchObject({ matchFormat: "single" })
    expect(options()).toEqual(["Partidas curtas", "Uma partida só *"])
    await waitFor(() => expect(closeTab()).toBe(false))
  })

  test("going back to short tells the total once it is saved", async () => {
    await open(single)
    choose("Partidas curtas")

    expect(description()).toBe("Partidas de 10 min. O total aparece depois de salvar.")
  })

  test("saving something else keeps the single match", async () => {
    const api = await open(single)
    api.handlers[SAVE] = () => Response.json(single)
    save()
    await screen.findByText("Preparo salvo.")

    expect(api.writes().at(-1)?.body).toMatchObject({ matchFormat: "single" })
  })
})

test("with three teams there is nothing to choose, and short matches are sent", async () => {
  const api = await open(gameOf({ teams: three }))
  expect(field()).toBeNull()
  expect(screen.getByText("A cor e os goleiros travam quando a partida começar.")).toBeDefined()
  api.handlers[SAVE] = () => Response.json(gameOf({ teams: three }))
  save()
  await screen.findByText("Preparo salvo.")

  expect(api.writes().at(-1)?.body).toMatchObject({ matchFormat: "short" })
})

describe("with the single match chosen and not saved, three teams drawn on another device", () => {
  const now = gameOf({ teams: drawnAgain, setup: setupOf() })

  async function leavesNothingBehind() {
    expect((await screen.findByRole("alert")).textContent).toBe(TEAMS_CHANGED)
    expect(field()).toBeNull()
    await waitFor(() => expect(closeTab()).toBe(false))
  }

  test("take the choice away, and say it", async () => {
    const api = await open()
    choose("Uma partida só")
    api.handlers[GET] = () => Response.json(now)
    await act(() => api.queryClient.invalidateQueries({ queryKey: ["groups", SLUG] }))

    await leavesNothingBehind()
  })

  test("make the API refuse it, and the same is said", async () => {
    const api = await open()
    choose("Uma partida só")
    api.handlers[SAVE] = () => refusal(409, "single_match_needs_two_teams", "Só dá para jogar uma partida só com 2 times.")
    api.handlers[GET] = () => Response.json(now)
    save()

    await waitFor(() => expect(field()).toBeNull())
    await leavesNothingBehind()
  })
})

describe("with the format changed on another device, and nothing chosen here", () => {
  const START = `POST ${PATH}/matches`
  const CHANGED = "O formato mudou em outro aparelho. Confira antes de começar."
  const match = matchOf()
  const tapStart = () => fireEvent.click(screen.getByRole("button", { name: "Começar a partida" }))
  const leadsToTheMatch = () => waitFor(() => expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/sessions/${base.id}/matches/${match.id}`))

  test.each([
    ["short to single", gameOf(), single, ["Partidas curtas", "Uma partida só *"]],
    ["single to short", single, gameOf(), ["Partidas curtas *", "Uma partida só"]],
  ])("%s: starting shows it first, and only the next tap starts", async (_, before, now, shown) => {
    const api = await open(before)
    api.handlers[GET] = () => Response.json(now)
    api.handlers[START] = () => Response.json(match, { status: 201 })
    tapStart()

    expect((await screen.findByRole("alert")).textContent).toBe(CHANGED)
    expect(options()).toEqual(shown)
    expect(api.writes()).toEqual([])
    tapStart()
    await leadsToTheMatch()
    expect(api.writes()).toEqual([{ route: START, body: firstMatch }])
  })

  describe("while the question about an empty goal is open", () => {
    const missingGoalkeepers = [{ slot: { side: "a" as const }, fallbacks: { guestIds: [], fieldPlayerIds: [], replacementIds: [] } }]
    const withEmptyGoal = (game: Session): Session => ({
      ...game,
      config: { ...game.config, goalkeeperMode: "fixed" },
      setup: setupOf({ firstMatch, missingGoalkeepers }),
    })
    const playAnyway = () => screen.findByRole("button", { name: /^Jogar assim/ })

    test("playing anyway does not start", async () => {
      const api = await open(withEmptyGoal(gameOf()))
      tapStart()
      const answer = await playAnyway()
      api.handlers[GET] = () => Response.json(withEmptyGoal(single))
      fireEvent.click(answer)

      expect((await screen.findByRole("alert")).textContent).toBe(CHANGED)
      expect(api.writes()).toEqual([])
    })

    test("the change that gets here closes the question, which covers the format", async () => {
      const api = await open(withEmptyGoal(gameOf()))
      tapStart()
      await playAnyway()
      api.handlers[GET] = () => Response.json(withEmptyGoal(single))
      await act(() => api.queryClient.invalidateQueries({ queryKey: ["groups", SLUG] }))

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      expect(screen.getByRole("alert").textContent).toBe(CHANGED)
      expect(api.writes()).toEqual([])
    })
  })
})
