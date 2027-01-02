import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { GroupRole, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { closeTab } from "../../../../../../../../features/navigation/test-support"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import { identityOf, later, matchOf, sessionOf, SESSIONS_PATH, sessionTeamsOf, setupOf } from "../../../../../../../../features/sessions/test-support"
import { sessionQuery } from "../../../../../../../../features/sessions/session-queries"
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
const reserve = identityOf("Gil")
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
  vi.useRealTimers()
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
    api.handlers[SAVE] = () => {
      api.handlers[GET] = () => Response.json(now)
      return refusal(409, "single_match_needs_two_teams", "Só dá para jogar uma partida só com 2 times.")
    }
    save()

    await waitFor(() => expect(field()).toBeNull())
    await leavesNothingBehind()
  })
})

const START = `POST ${PATH}/matches`
const CHANGED = "O formato mudou em outro aparelho. Confira e toque de novo."
const match = matchOf()
const tapStart = () => fireEvent.click(screen.getByRole("button", { name: "Começar a partida" }))
const leadsToTheMatch = () => waitFor(() => expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/sessions/${base.id}/matches/${match.id}`))

describe("with the format changed on another device, and nothing chosen here", () => {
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
    const [ana] = two[0]!.players
    const missingGoalkeepers = [
      { slot: { side: "a" as const }, fallbacks: { guestIds: [], fieldPlayerIds: [ana!.id], replacementIds: [reserve.id] } },
    ]
    const withEmptyGoal = (game: Session): Session => ({
      ...game,
      config: { ...game.config, goalkeeperMode: "fixed" },
      queue: [reserve],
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

    test("somebody put in the goal is not sent, and the next tap asks again", async () => {
      const api = await open(withEmptyGoal(gameOf()))
      tapStart()
      fireEvent.click(await screen.findByRole("button", { name: /^Troca/ }))
      fireEvent.click(await screen.findByRole("button", { name: /Ana/ }))
      api.handlers[GET] = () => Response.json(withEmptyGoal(single))
      fireEvent.click(await screen.findByRole("button", { name: /Gil/ }))

      expect((await screen.findByRole("alert")).textContent).toBe(CHANGED)
      expect(api.writes()).toEqual([])
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      tapStart()
      expect(await playAnyway()).toBeDefined()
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

describe("with only a color chosen here", () => {
  const blue = { name: "Azul", hex: "#2F6FD6" }
  const sent = { vests: [{ teamId: two[0]!.id, ...blue, addToVenue: false }], goalkeepers: [], firstMatch }
  /** The query waits 1 s before its only other try. */
  const AFTER_RETRY_MS = 1_050
  const hasBlue = () => screen.getByRole("button", { name: /^Time Azul\s*Trocar$/ })

  async function openWithBlue() {
    const api = await open()
    fireEvent.click(screen.getByRole("button", { name: /^Time Amarelo\s*Trocar$/ }))
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Azul" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    return api
  }

  function takesAll(api: Awaited<ReturnType<typeof open>>) {
    api.handlers[SAVE] = () => Response.json(single)
    api.handlers[START] = () => Response.json(match, { status: 201 })
  }

  test.each([
    ["saving", save, [SAVE]],
    ["starting", tapStart, [SAVE, START]],
  ])("%s does not undo the format of another device: shows it, keeps the color, and the next tap goes on", async (_, tap, routes) => {
    const api = await openWithBlue()
    takesAll(api)
    api.handlers[GET] = () => Response.json(single)
    tap()

    expect((await screen.findByRole("alert")).textContent).toBe(CHANGED)
    expect(options()).toEqual(["Partidas curtas", "Uma partida só *"])
    expect(hasBlue()).toBeDefined()
    expect(closeTab()).toBe(true)
    expect(api.writes()).toEqual([])
    tap()
    await waitFor(() => expect(api.writes().map(({ route }) => route)).toEqual(routes))
    expect(api.writes()[0]?.body).toEqual({ ...sent, matchFormat: "single" })
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
  })

  test.each([
    ["saving", save, [SAVE]],
    ["starting", tapStart, [SAVE, START]],
  ])("%s with nothing changed elsewhere takes one tap, and sends once", async (_, tap, routes) => {
    const api = await openWithBlue()
    takesAll(api)
    tap()
    tap()

    await waitFor(() => expect(api.writes().map(({ route }) => route)).toEqual(routes))
    await screen.findByText("Preparo salvo.")
    expect(api.writes().map(({ route }) => route)).toEqual(routes)
    expect(api.writes()[0]?.body).toEqual({ ...sent, matchFormat: "short" })
  })

  test("a game that cannot be read again sends nothing, says why, and keeps the color", async () => {
    const api = await openWithBlue()
    vi.useFakeTimers()
    api.handlers[GET] = () => refusal(503, "session_busy", "Tenta de novo.")
    save()
    await act(() => vi.advanceTimersByTimeAsync(AFTER_RETRY_MS))

    expect(screen.getByRole("alert").textContent).toContain("Tenta de novo.")
    expect(hasBlue()).toBeDefined()
    expect(api.writes()).toEqual([])
  })
})

test("the format chosen here wins over the one of another device", async () => {
  const api = await open(single)
  choose("Partidas curtas")
  await act(async () => {
    api.queryClient.setQueryData(sessionQuery(SLUG, base.id).queryKey, { ...gameOf(), changeover: null })
  })
  api.handlers[GET] = () => Response.json(single)
  api.handlers[SAVE] = () => Response.json(gameOf())
  save()
  await screen.findByText("Preparo salvo.")

  expect(api.writes().map(({ body }) => body)).toMatchObject([{ matchFormat: "short" }])
  expect(screen.queryByText(CHANGED)).toBeNull()
})

test("what changed while it was being saved is not told after it is saved", async () => {
  const missing = { slot: { side: "a" as const }, fallbacks: { guestIds: [], fieldPlayerIds: [two[0]!.players[0]!.id], replacementIds: [reserve.id] } }
  const asking = (game: Session): Session => ({
    ...game,
    config: { ...game.config, goalkeeperMode: "fixed" },
    queue: [reserve],
    setup: setupOf({ firstMatch, missingGoalkeepers: [missing] }),
  })
  const api = await open(asking(gameOf()))
  tapStart()
  fireEvent.click(await screen.findByRole("button", { name: /^Troca/ }))
  fireEvent.click(await screen.findByRole("button", { name: /Ana/ }))
  const { response, answer } = later()
  api.handlers[SAVE] = () => response
  fireEvent.click(await screen.findByRole("button", { name: /Gil/ }))
  await waitFor(() => expect(api.writes()).toHaveLength(1))
  act(() => void api.queryClient.setQueryData(sessionQuery(SLUG, base.id).queryKey, { ...asking(single), changeover: null }))
  await screen.findByText(CHANGED)
  api.handlers[START] = () => refusal(409, "empty_team", "O Time Amarelo está sem jogadores.")
  answer(Response.json(gameOf()))

  await screen.findByText("O Time Amarelo está sem jogadores.")
  expect(screen.queryByText(CHANGED)).toBeNull()
})
