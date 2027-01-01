import { IDBFactory } from "fake-indexeddb"
import { act, cleanup, waitFor } from "@testing-library/react"
import type { QueryClient } from "@tanstack/react-query"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { settle } from "../../access/test-support"
import { groupsAs, renderSignedIn, SESSION as ACCOUNT } from "../../group-shell/testing"
import { refusal, stubApi } from "../../players/test-support"
import { attendanceQuery, confirmReader } from "../../sessions/attendance-queries"
import { attendanceOf, attendancePlayerOf } from "../../sessions/test-support"
import { createDeviceCommandQueue } from "../adapters/device-command-queue"
import { readSnapshot, setActiveAccount, writeSnapshot } from "../adapters/device-snapshots"
import { SnapshotKeeper } from "./snapshot-keeper"
import { idOf, matchWith, PLACE, PLAYERS, ROUTES, SESSION } from "./testing"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

const NOW = Date.UTC(2031, 0)
const USER_ID = ACCOUNT.user.id
const GIL = attendancePlayerOf({ name: "Gil", status: "queued", queuePosition: 1 })
const BIA = attendancePlayerOf({ name: "Bia", status: "queued", queuePosition: 2 })
/** Not open in this page. */
const OTHER = { ...PLACE, matchId: idOf(1) }
const OF_OTHER_SESSION = { ...PLACE, sessionId: idOf(2), matchId: idOf(3) }
const unanswered = () => new Promise<never>(() => {})

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date", "performance"] })
  vi.stubGlobal("indexedDB", new IDBFactory())
  vi.stubEnv("OFFLINE_SHELL", "on")
  auth.getSession.mockImplementation(unanswered)
  await setActiveAccount(USER_ID)
  await keep(OTHER)
  await keep(OF_OTHER_SESSION)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const keep = ({ sessionId, matchId }: typeof PLACE) =>
  writeSnapshot({
    accountId: USER_ID,
    matchId,
    group: groupsAs("admin")[0]!,
    match: { ...matchWith([], { id: matchId }), receivedAtMs: performance.now(), receivedAtWallMs: NOW },
    session: { ...SESSION, id: sessionId },
    attendance: attendanceOf({ players: [GIL, BIA] }),
  })

const kept = (place: typeof PLACE) => readSnapshot(place, { ms: 0, wallMs: NOW })
const namesIn = async (place: typeof PLACE) => (await kept(place))?.attendance?.players.map(({ name }) => name)

async function readList(client: QueryClient, answer: () => Response) {
  stubApi({ [ROUTES.attendance]: answer, [ROUTES.session]: () => Response.json(SESSION) })
  const list = attendanceQuery(PLACE.slug, PLACE.sessionId)
  await act(async () => {
    await client.fetchQuery({ ...list, retry: false, staleTime: 0 }).catch(() => {})
    await settle()
  })
}

const openApp = () => renderSignedIn(<SnapshotKeeper />, { role: "admin" }).queryClient

test.each([
  ["refuses it with a 401", (client: QueryClient) => readList(client, () => refusal(401, "unauthenticated", "Entre."))],
  ["refuses it with a 404", (client: QueryClient) => readList(client, () => refusal(404, "not_found", "Não encontramos."))],
  [
    "is of another account",
    async (client: QueryClient) => {
      await readList(client, () => new Response("", { status: 503 }))
      auth.getSession.mockResolvedValue({ data: { ...ACCOUNT, user: { ...ACCOUNT.user, id: "u2" } }, error: null })
      stubApi({ "GET /groups": unanswered })
      confirmReader(client, PLACE, USER_ID, "").catch(() => {})
      await act(settle)
    },
  ],
])("no match of the session keeps the list once the API %s", async (_, refuse) => {
  await refuse(openApp())

  await waitFor(async () => expect((await kept(OTHER))?.attendance).toBeNull())
  expect(await namesIn(OF_OTHER_SESSION)).toEqual(["Gil", "Bia"])
})

test("the list stays while the API only fails", async () => {
  await readList(openApp(), () => new Response("", { status: 503 }))

  expect(await namesIn(OTHER)).toEqual(["Gil", "Bia"])
})

test("who comes in by what waits to be sent keeps the name, and what waits stays", async () => {
  const queue = createDeviceCommandQueue({ accountId: USER_ID, ...OTHER })
  const squad = { goalkeeperMode: "per_team", reservedGoalkeeperIds: [], players: [] } as const
  const command = { type: "substitution", clientEventId: idOf(9), playedS: 60, seenPauses: [], outPlayerId: PLAYERS.ANA.id, inPlayerId: GIL.id, reason: "none", isTemporary: true, squad } as const
  await queue.append({ command, givenAtMs: 0, givenAtWallMs: NOW })
  await readList(openApp(), () => refusal(404, "not_found", "Não encontramos."))

  await waitFor(async () => expect((await kept(OTHER))?.attendance).toBeNull())
  const names = (await kept(OTHER))?.match.people.map(({ name }) => name)
  expect(names).toContain("Gil")
  expect(names).not.toContain("Bia")
  expect((await queue.read()).pending).toMatchObject([{ command }])
})
