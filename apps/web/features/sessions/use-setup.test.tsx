import type { ReactNode } from "react"
import { QueryClientProvider, useQuery } from "@tanstack/react-query"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { PlayerIdentity, SaveSetupRequest, Session, Setup } from "@meujogo/shared"
import { ACCESS_QUERY_KEY, createQueryClient } from "../../lib/query-client"
import { groupsAs, SESSION as ACCOUNT } from "../group-shell/testing"
import { SLUG, stubApi } from "../players/test-support"
import { sessionQuery, useStartMatch } from "./session-queries"
import type { DrawnSession } from "./setup-draft"
import { identityOf, matchOf, sessionOf, SESSIONS_PATH, sessionTeamsOf, setupOf } from "./test-support"
import { useSetup } from "./use-setup"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("../../lib/auth-client", () => ({ authClient: auth }))

const [marcao, juninho, beto] = ["Marcão", "Juninho", "Beto"].map((name) => identityOf(name, { position: "goalkeeper" })) as [PlayerIdentity, PlayerIdentity, PlayerIdentity]
const teams = sessionTeamsOf([identityOf("Ana")], [identityOf("Caio")], [identityOf("Enzo")])
const [yellow, red, black] = teams.map(({ id }) => id) as [string, string, string]
const firstMatch = { teamAId: yellow, teamBId: red }
const otherMatch = { teamAId: black, teamBId: red }
const blue = { name: "Azul", hex: "#2F6FD6", addToVenue: false }
const base = sessionOf({ status: "drawn", teams })
const PATH = `${SESSIONS_PATH}/${base.id}`
const [GET, SAVE, START] = [`GET ${PATH}`, `PUT ${PATH}/setup`, `POST ${PATH}/matches`]

const inGoal = (side: "a" | "b", player: PlayerIdentity) => ({ slot: { side }, player, replacement: null, isImprovised: false })
const sent = (side: "a" | "b", { id }: PlayerIdentity) => ({ slot: { side }, playerId: id })
const choiceOf = (player: PlayerIdentity) => ({ player, replacement: null })

const gameOf = (setup: Partial<Setup> = {}, fields: Partial<Session> = {}): Session => ({
  ...base,
  config: { ...base.config, goalkeeperMode: "fixed" },
  setup: setupOf({ firstMatch, goalkeepers: [inGoal("a", marcao)], availableGoalkeepers: [juninho, beto], ...setup }),
  ...fields,
})

beforeEach(() => void auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** Opens the setup, which goes on showing `shown` while another device saves `now`. */
function openStale(shown: Session, now: Session) {
  const api = stubApi({
    [GET]: () => Response.json(now),
    [SAVE]: () => Response.json(now),
    [START]: () => Response.json(matchOf(), { status: 201 }),
  })
  const queryClient = createQueryClient()
  queryClient.setQueryData(ACCESS_QUERY_KEY, { status: "signed_in", account: ACCOUNT.user, groups: groupsAs("admin") })
  const query = sessionQuery(SLUG, base.id)
  queryClient.setQueryData(query.queryKey, { ...shown, changeover: null })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  const { result } = renderHook(
    () => {
      const { data } = useQuery({ ...query, enabled: false })
      const starting = useStartMatch(SLUG, base.id, ACCOUNT.user.id)
      return useSetup({ slug: SLUG, session: data as DrawnSession, accountId: ACCOUNT.user.id, canAddToVenue: true, starting })
    },
    { wrapper }
  )
  const settled = () => waitFor(() => expect(queryClient.isMutating()).toBe(0))
  return {
    setup: result,
    routes: () => api.writes().map(({ route }) => route),
    bodies: () => api.writes().map(({ body }) => body as SaveSetupRequest),
    async tap(name: "save" | "start") {
      act(() => result.current[name]())
      await settled()
    },
    settled,
    serve(game: Session) {
      api.handlers[GET] = () => Response.json(game)
    },
  }
}

describe("with only a color chosen here", () => {
  test.each([
    ["the goalkeepers", { goalkeepers: [inGoal("a", juninho), inGoal("b", beto)] }, { goalkeepers: [sent("a", juninho), sent("b", beto)], firstMatch }],
    ["the 1st match", { firstMatch: otherMatch }, { goalkeepers: [sent("a", marcao)], firstMatch: otherMatch }],
  ])("saving keeps %s that another device saved", async (_, saved, kept) => {
    const { setup, tap, bodies } = openStale(gameOf(), gameOf(saved))
    act(() => setup.current.pickVest(yellow, blue))
    await tap("save")

    expect(bodies()).toEqual([{ vests: [{ teamId: yellow, ...blue }], matchFormat: "short", ...kept }])
    expect(setup.current.haveTeamsChanged).toBe(false)
  })

  test("starting shows the 1st match of another device first, and the next tap saves the color and starts it", async () => {
    const { setup, tap, routes, bodies } = openStale(gameOf({ goalkeepers: [] }), gameOf({ goalkeepers: [], firstMatch: otherMatch }))
    act(() => setup.current.pickVest(yellow, blue))
    await tap("start")

    expect(setup.current.haveTeamsChanged).toBe(true)
    expect(setup.current.draft.match).toEqual(otherMatch)
    expect(setup.current.isUnsaved).toBe(true)
    expect(routes()).toEqual([])
    await tap("start")
    expect(routes()).toEqual([SAVE, START])
    expect(bodies()).toMatchObject([{ vests: [{ teamId: yellow }], firstMatch: otherMatch }, otherMatch])
  })

  test("one that another device gave to another team is not sent, and its row says so", async () => {
    const taken = teams.map((team) => (team.id === red ? { ...team, name: "Time Azul", colorName: "Azul", colorHex: blue.hex } : team))
    const { setup, tap, routes } = openStale(gameOf(), gameOf({}, { teams: taken }))
    act(() => setup.current.pickVest(yellow, blue))
    await tap("save")

    expect(routes()).toEqual([])
    expect(setup.current.taken).toEqual({ [yellow]: "Time Azul" })
  })
})

describe("with a goalkeeper chosen here", () => {
  test("the choice stands over the one of another device, whose other goal is kept", async () => {
    const { setup, tap, bodies } = openStale(gameOf(), gameOf({ goalkeepers: [inGoal("a", beto), inGoal("b", marcao)] }))
    act(() => setup.current.pickGoalkeeper("a", choiceOf(juninho)))
    await tap("save")

    expect(bodies()).toMatchObject([{ goalkeepers: [sent("a", juninho), sent("b", marcao)] }])
  })

  test("one that another device put in the other goal is shown before it leaves that goal", async () => {
    const { setup, tap, routes, bodies } = openStale(gameOf(), gameOf({ goalkeepers: [inGoal("a", marcao), inGoal("b", juninho)] }))
    act(() => setup.current.pickGoalkeeper("a", choiceOf(juninho)))
    await tap("save")

    expect(setup.current.haveTeamsChanged).toBe(true)
    expect(routes()).toEqual([])
    await tap("save")
    expect(bodies()).toMatchObject([{ goalkeepers: [sent("a", juninho)] }])
  })
})

test("with the format chosen here, the goalkeeper of another device is kept", async () => {
  const two = { teams: teams.slice(0, 2) }
  const { setup, tap, bodies } = openStale(gameOf({}, two), gameOf({ goalkeepers: [inGoal("a", juninho)] }, two))
  act(() => setup.current.pickFormat("single"))
  await tap("save")

  expect(bodies()).toMatchObject([{ matchFormat: "single", goalkeepers: [sent("a", juninho)] }])
})

test("who answers about an empty goal does not take out who another device put there meanwhile", async () => {
  const missing = { slot: { side: "b" as const }, fallbacks: { guestIds: [beto.id], fieldPlayerIds: [], replacementIds: [] } }
  const api = openStale(gameOf({ missingGoalkeepers: [missing] }), gameOf({ missingGoalkeepers: [missing] }))
  await api.tap("start")
  await waitFor(() => expect(api.setup.current.emptyGoal?.key).toBe("b"))
  api.serve(gameOf({ goalkeepers: [inGoal("a", marcao), inGoal("b", juninho)] }))
  act(() => api.setup.current.fillGoal(sent("b", beto)))
  await api.settled()

  expect(api.routes()).toEqual([])
  expect(api.setup.current.haveTeamsChanged).toBe(true)
  expect(api.setup.current.emptyGoal).toBeNull()
})
