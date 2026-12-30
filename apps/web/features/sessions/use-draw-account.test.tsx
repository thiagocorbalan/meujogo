import type { DrawPreviewResponse, PlayerIdentity, Session } from "@meujogo/shared"
import { QueryClientProvider, useQuery, type QueryClient } from "@tanstack/react-query"
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { authClient } from "../../lib/auth-client"
import { ACCESS_QUERY_KEY, getQueryClient } from "../../lib/query-client"
import { OTHER_SESSION } from "../access/test-support"
import { apiFailure, groupsAs, SESSION } from "../group-shell/testing"
import { FakeEventSource } from "../live/test-support"
import { SLUG, stubApi } from "../players/test-support"
import type { BoardTeam, DrawBoard } from "./draw-board"
import { sessionQuery, type TimedSession } from "./session-queries"
import { attendanceOf, identityOf, previewOf, sessionOf, SESSIONS_PATH, sessionTeamsOf } from "./test-support"
import { useDraw } from "./use-draw"

vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const [ana, bia, caio, duda, enzo] = ["Ana", "Bia", "Caio", "Duda", "Enzo"].map((name) => identityOf(name)) as [
  PlayerIdentity,
  PlayerIdentity,
  PlayerIdentity,
  PlayerIdentity,
  PlayerIdentity,
]
const base = sessionOf()
const PATH = `${SESSIONS_PATH}/${base.id}`
const GET = `GET ${PATH}`
const PREVIEW = `POST ${PATH}/draw/preview`
const ATTENDANCE = `GET ${PATH}/attendance`
const CHANGED = "A presença ou os times mudaram. Sorteia de novo."

const first = previewOf([[ana, bia], [caio, duda]], { queue: [enzo] })
const other = previewOf([[ana, caio], [bia, duda]], { queue: [enzo], attendanceVersion: "v2" })
const drawnWith = ({ teams, queue }: DrawPreviewResponse): Partial<Session> => ({
  status: "drawn",
  teams: sessionTeamsOf(...teams.map(({ players }) => players)),
  queue,
})
const changed = () => apiFailure(409, "attendance_changed", CHANGED)
const missing = (missingPlayers: number) => () =>
  Response.json(
    { code: "not_enough_players", message: `Faltam ${String(missingPlayers)} jogadores.`, details: { missingPlayers } },
    { status: 409 }
  )
const attendanceMissing = (missingForDraw: number) => () => {
  const { counter, ...attendance } = attendanceOf()
  return Response.json({ ...attendance, counter: { ...counter, missingForDraw } })
}
const busy = () => apiFailure(503, "session_busy", "Tenta de novo.")

let queryClient: QueryClient

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

async function open(game: Partial<Session> = {}, preview: () => Response | Promise<Response> = () => Response.json(first)) {
  const session = { ...base, ...game }
  const api = stubApi({ [GET]: () => Response.json(session), [PREVIEW]: preview })
  queryClient.setQueryData(sessionQuery(SLUG, base.id).queryKey, session as TimedSession)
  const { result } = renderHook(
    () => {
      const { data } = useQuery(sessionQuery(SLUG, base.id))
      return useDraw({ slug: SLUG, session: data!, email: SESSION.user.email, onSaved: vi.fn() })
    },
    { wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> }
  )
  await pass(0)
  const answerPreview = (answer: () => Response | Promise<Response>) => (api.handlers[PREVIEW] = answer)
  const namesOnScreen = () => result.current.board && namesOf(result.current.board)
  return { ...api, result, answerPreview, namesOnScreen }
}

const namesOf = ({ teams, queue }: Pick<DrawBoard, "queue"> & { teams: readonly Pick<BoardTeam, "players">[] }) =>
  [...teams.map(({ players }) => players), queue].map((players) => players.map(({ name }) => name))

/** Somebody else changed something, and the screen had the time to read it. */
async function hear() {
  FakeEventSource.last.update({ changes: ["attendance"] })
  await pass(300)
  await pass(0)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(authClient.getSession).mockResolvedValue({ data: SESSION, error: null } as never)
  queryClient = getQueryClient()
  queryClient.setQueryData(ACCESS_QUERY_KEY, {
    status: "signed_in",
    account: { name: SESSION.user.name, email: SESSION.user.email, image: null },
    groups: groupsAs("admin"),
  })
})

afterEach(() => {
  cleanup()
  toast.dismiss()
  queryClient.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe("a request that the screen makes by itself, when the login changes right before it", () => {
  const NOBODY = { data: null, error: null }

  /** What is on the screen and was asked of the API when, after the game is read again, the login is another. */
  async function hearWithLogin(screen: Awaited<ReturnType<typeof open>>, login: unknown, game: Partial<Session> = {}) {
    screen.handlers[GET] = () => {
      vi.mocked(authClient.getSession).mockResolvedValue(login as never)
      return Response.json({ ...base, ...game })
    }
    const before = screen.writes().length
    await hear()
    for (let time = 0; time < 10; time++) await pass(10_000)
    return screen.writes().length - before
  }

  test.each([
    ["another account", OTHER_SESSION],
    ["nobody", NOBODY],
  ])("with %s, the teams are not sent, and nothing is said of what nobody asked for", async (_, login) => {
    const screen = await open()

    expect(await hearWithLogin(screen, login)).toBe(0)
    expect(toast.getToasts()).toEqual([])
    expect(screen.result.current.failure).toBeNull()
    expect(screen.namesOnScreen()).toEqual(namesOf(first))
    expect(screen.result.current.isUnsaved).toBe(true)
  })

  test("with another account, the teams that somebody else saved are not asked about", async () => {
    const screen = await open(drawnWith(first))

    expect(await hearWithLogin(screen, OTHER_SESSION, drawnWith(other))).toBe(0)
    expect(toast.getToasts()).toEqual([])
  })

  test("with another account, a lack of people that was solved draws nothing", async () => {
    const screen = await open({}, missing(3))
    screen.handlers[ATTENDANCE] = attendanceMissing(0)

    expect(await hearWithLogin(screen, OTHER_SESSION)).toBe(0)
    expect(toast.getToasts()).toEqual([])
  })

  test("a check made again looks at the login first", async () => {
    const screen = await open()
    screen.answerPreview(busy)
    await hear()
    vi.mocked(authClient.getSession).mockResolvedValue(OTHER_SESSION as never)
    const before = screen.writes().length
    await pass(100_000)

    expect(screen.writes()).toHaveLength(before)
    expect(toast.getToasts()).toEqual([])
  })

  test("a login that cannot be read is tried again, and the teams go only once it is known", async () => {
    const screen = await open()
    screen.answerPreview(changed)
    screen.handlers[GET] = () => {
      vi.mocked(authClient.getSession).mockRejectedValue(new TypeError("Failed to fetch"))
      return Response.json(base)
    }
    await hear()
    expect(screen.writes()).toHaveLength(1)
    expect(screen.result.current.failure).toBeNull()

    vi.mocked(authClient.getSession).mockResolvedValue({ data: SESSION, error: null } as never)
    await pass(2_000)
    await pass(0)
    expect(screen.result.current.failure?.message).toBe(CHANGED)
  })
})
