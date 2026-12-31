import type { DrawPreviewRequest, DrawPreviewResponse, PlayerIdentity, Session } from "@meujogo/shared"
import { QueryClientProvider, useQuery, type QueryClient } from "@tanstack/react-query"
import { act, cleanup, renderHook } from "@testing-library/react"
import { vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { authClient } from "../../lib/auth-client"
import { ACCESS_QUERY_KEY, getQueryClient } from "../../lib/query-client"
import { apiFailure, groupsAs, SESSION } from "../group-shell/testing"
import { FakeEventSource } from "../live/test-support"
import { SLUG, stubApi } from "../players/test-support"
import type { BoardTeam, DrawBoard } from "./draw-board"
import { sessionQuery, type TimedSession } from "./session-queries"
import { attendanceOf, identityOf, previewOf, sessionOf, SESSIONS_PATH, sessionTeamsOf } from "./test-support"
import { useDraw } from "./use-draw"

export const [ana, bia, caio, duda, enzo] = ["Ana", "Bia", "Caio", "Duda", "Enzo"].map((name) => identityOf(name)) as [
  PlayerIdentity,
  PlayerIdentity,
  PlayerIdentity,
  PlayerIdentity,
  PlayerIdentity,
]
export const base = sessionOf()
const PATH = `${SESSIONS_PATH}/${base.id}`
export const GET = `GET ${PATH}`
export const PREVIEW = `POST ${PATH}/draw/preview`
export const ATTENDANCE = `GET ${PATH}/attendance`
export const SAVE = `PUT ${PATH}/draw`
export const CHANGED = "A presença ou os times mudaram. Sorteia de novo."

export const first = previewOf([[ana, bia], [caio, duda]], { queue: [enzo] })
export const other = previewOf([[ana, caio], [bia, duda]], { queue: [enzo], attendanceVersion: "v2" })
export const drawnWith = ({ teams, queue }: DrawPreviewResponse): Partial<Session> => ({
  status: "drawn",
  teams: sessionTeamsOf(...teams.map(({ players }) => players)),
  queue,
})
export const changed = () => apiFailure(409, "attendance_changed", CHANGED)
export const missing = (missingPlayers: number) => () =>
  Response.json(
    { code: "not_enough_players", message: `Faltam ${String(missingPlayers)} jogadores.`, details: { missingPlayers } },
    { status: 409 }
  )
export const attendanceMissing = (missingForDraw: number) => () => {
  const { counter, ...attendance } = attendanceOf()
  return Response.json({ ...attendance, counter: { ...counter, missingForDraw } })
}
export const busy = () => apiFailure(503, "session_busy", "Tenta de novo.")

let queryClient: QueryClient

export const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

export async function openDraw(
  game: Partial<Session> = {},
  preview: () => Response | Promise<Response> = () => Response.json(first)
) {
  const onSaved = vi.fn()
  const session = { ...base, ...game }
  const api = stubApi({ [GET]: () => Response.json(session), [PREVIEW]: preview })
  queryClient.setQueryData(sessionQuery(SLUG, base.id).queryKey, session as TimedSession)
  const { result, unmount } = renderHook(
    () => {
      const { data } = useQuery(sessionQuery(SLUG, base.id))
      return useDraw({ slug: SLUG, session: data!, accountId: SESSION.user.id, onSaved })
    },
    { wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> }
  )
  await pass(0)
  const serve = (fields: Partial<Session>) => (api.handlers[GET] = () => Response.json({ ...base, ...fields }))
  const answerPreview = (answer: () => Response | Promise<Response>) => (api.handlers[PREVIEW] = answer)
  const namesOnScreen = () => result.current.board && namesOf(result.current.board)
  const lastPreview = () => api.writes().findLast(({ route }) => route === PREVIEW)?.body as DrawPreviewRequest
  return { ...api, onSaved, result, unmount, serve, answerPreview, namesOnScreen, lastPreview }
}

export const namesOf = ({ teams, queue }: Pick<DrawBoard, "queue"> & { teams: readonly Pick<BoardTeam, "players">[] }) =>
  [...teams.map(({ players }) => players), queue].map((players) => players.map(({ name }) => name))

/** Somebody else changed something, and the screen had the time to read it. */
export async function hear() {
  FakeEventSource.last.update({ changes: ["attendance"] })
  await pass(300)
  await pass(0)
}

/** The least time between two checks. */
export const GAP_MS = 6_000

/** Long enough since the last check for the next one to be made at once. */
export async function passGap() {
  await pass(GAP_MS)
  await pass(0)
}

/** Before each test. The file of the test is the one that replaces `lib/auth-client`. */
export function signInToDraw() {
  vi.useFakeTimers()
  vi.mocked(authClient.getSession).mockResolvedValue({ data: SESSION, error: null } as never)
  queryClient = getQueryClient()
  queryClient.setQueryData(ACCESS_QUERY_KEY, {
    status: "signed_in",
    account: { id: SESSION.user.id, name: SESSION.user.name, email: SESSION.user.email, image: null },
    groups: groupsAs("admin"),
  })
}

export function leaveDraw() {
  cleanup()
  toast.dismiss()
  queryClient.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
}
