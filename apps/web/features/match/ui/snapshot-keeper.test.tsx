import { IDBFactory } from "fake-indexeddb"
import { act, cleanup, waitFor } from "@testing-library/react"
import { QueryClient } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { AttendanceResponse, Match } from "@meujogo/shared"
import { ApiError } from "../../../lib/api-client"
import { received } from "../../../lib/device-clock"
import { ACCESS_QUERY_KEY } from "../../../lib/query-client"
import { settle } from "../../access/test-support"
import { groupsAs, renderSignedIn, SESSION as ACCOUNT } from "../../group-shell/testing"
import { playerOf, SLUG, stubApi } from "../../players/test-support"
import { attendanceQuery } from "../../sessions/attendance-queries"
import { sessionQuery } from "../../sessions/session-queries"
import { createDeviceCommandQueue } from "../adapters/device-command-queue"
import { matchQuery } from "./match-queries"
import { restoreMatch } from "./match-snapshots"
import { SnapshotKeeper } from "./snapshot-keeper"
import { ENDED, goalOf, matchWith, PLACE, PLAYERS, SESSION } from "./testing"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

const NOW = Date.UTC(2031, 0)
const HOUR_MS = 60 * 60 * 1000
const PHOTO = "https://fotos.example/ana.jpg"

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date", "performance"] })
  vi.stubGlobal("indexedDB", new IDBFactory())
  vi.stubEnv("OFFLINE_SHELL", "on")
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
  stubApi({ "GET /groups": () => Response.json({ groups: groupsAs("admin") }) })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const withPhoto = (match: Match = matchWith([goalOf(1, PLAYERS.ANA)])): Match => ({
  ...match,
  teams: { ...match.teams, a: { ...match.teams.a, players: match.teams.a.players.map((player) => ({ ...player, avatarUrl: PHOTO })) } },
  people: match.people.map((player) => ({ ...player, avatarUrl: PHOTO })),
})
/** With what the API must not send, and that would not be kept anyway. */
const RATED = { ...playerOf({ name: "Bia", avatarUrl: PHOTO, skill: "high" }), email: "bia@email.com", status: "confirmed", queuePosition: null, teamId: null, isActive: true }
const ATTENDANCE = {
  players: [RATED],
  counter: { outfieldConfirmed: 1, teamCount: 0, missingForNextTeam: null, missingForDraw: 0, goalkeepersConfirmed: 0, goalkeeperLimit: null },
  openSpots: [],
  me: null,
  serverNow: "2026-11-10T23:03:00.000Z",
} as unknown as AttendanceResponse

function openApp(role: "admin" | "player" = "admin") {
  return renderSignedIn(<SnapshotKeeper />, { role }).queryClient
}

async function readMatch(client: QueryClient, match = withPhoto(), place = PLACE) {
  await act(async () => {
    client.setQueryData(sessionQuery(place.slug, place.sessionId).queryKey, { ...SESSION, changeover: null })
    client.setQueryData(attendanceQuery(place.slug, place.sessionId).queryKey, ATTENDANCE)
    client.setQueryData(matchQuery(place).queryKey, received(match))
    await settle()
  })
}

const openedAgain = () => restoreMatch(new QueryClient(), PLACE)

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve) => {
    const request = indexedDB.open("meujogo-match")
    request.onsuccess = () => resolve(request.result)
  })
}

async function everything(): Promise<string> {
  const database = await openDatabase()
  const stores = await Promise.all(
    [...database.objectStoreNames].map(
      (name) =>
        new Promise((resolve) => {
          const request = database.transaction(name).objectStore(name).getAll()
          request.onsuccess = () => resolve([name, request.result])
        })
    )
  )
  database.close()
  return JSON.stringify(stores)
}

const goal = { type: "goal", clientEventId: "99999999-9999-4999-8999-000000000101", playedS: 60, seenPauses: [], playerId: PLAYERS.ANA.id, isPenalty: false } as const
const leaveCommand = () =>
  createDeviceCommandQueue({ accountId: ACCOUNT.user.id, ...PLACE }).append({ command: goal, givenAtMs: 0, givenAtWallMs: Date.now() })

describe("a match that was read", () => {
  test("opens again, with the score, the rules and who can come in", async () => {
    await readMatch(openApp())
    const snapshot = await openedAgain()

    expect(snapshot?.match.score).toEqual({ a: 1, b: 0 })
    expect(snapshot?.session.config).toEqual(SESSION.config)
    expect(snapshot?.attendance?.players.map(({ name }) => name)).toEqual(["Bia"])
    expect(snapshot?.group).toMatchObject({ slug: SLUG, role: "admin" })
  })

  test("leaves on the device no e-mail, photo address, attribute of a player or secret of the session", async () => {
    await readMatch(openApp())
    const kept = await everything()

    expect(kept).toContain("Bia")
    expect(kept).not.toMatch(/@|https?:|avatars?\/|skill|fieldPosition|"pace"|token|cookie/)
  })

  test("without who can come in for who only watches", async () => {
    await readMatch(openApp("player"))

    expect((await openedAgain())?.attendance).toBeNull()
  })

  test("goes on counting the time that the page was closed, by the clock on the wall", async () => {
    await readMatch(openApp())
    vi.setSystemTime(NOW + 5 * 60_000)
    const snapshot = await openedAgain()

    expect(performance.now() - (snapshot?.match.receivedAtMs ?? 0)).toBe(5 * 60_000)
  })

  test.each([
    [24, true],
    [24.01, false],
  ])("after %s hours, opens: %s", async (hours, opens) => {
    await readMatch(openApp())
    vi.setSystemTime(NOW + hours * HOUR_MS)

    expect((await openedAgain()) !== null).toBe(opens)
  })
})

describe("is thrown away", () => {
  test("when it is broken, and does not open", async () => {
    await readMatch(openApp())
    const database = await openDatabase()
    database.transaction("snapshots", "readwrite").objectStore("snapshots").put({ accountId: "u1", matchId: PLACE.matchId, match: { score: 9 } })
    database.close()

    await waitFor(async () => expect(await openedAgain()).toBeNull())
    await waitFor(async () => expect(await everything()).not.toContain(PLACE.matchId))
  })

  test("when the match is over and nothing waits to be sent", async () => {
    const client = openApp()
    await readMatch(client)
    await readMatch(client, matchWith([], ENDED))

    await waitFor(async () => expect(await openedAgain()).toBeNull())
  })

  test("not while something of it still waits", async () => {
    const client = openApp()
    await leaveCommand()
    await readMatch(client, matchWith([], ENDED))

    expect(await openedAgain()).not.toBeNull()
  })

  test("when the session of the person is over, and what waits stays", async () => {
    const client = openApp()
    await readMatch(client)
    await leaveCommand()
    await act(async () => {
      client.setQueryData(ACCESS_QUERY_KEY, { status: "signed_out" })
      await settle()
    })

    await waitFor(async () => expect(await openedAgain()).toBeNull())
    expect(await everything()).toContain(goal.clientEventId)
  })

  test("when another account signs in", async () => {
    const client = openApp()
    await readMatch(client)
    await act(async () => {
      client.setQueryData(ACCESS_QUERY_KEY, { status: "signed_in", account: { ...ACCOUNT.user, id: "u2" }, groups: groupsAs("admin") })
      await settle()
    })

    await waitFor(async () => expect(await everything()).not.toContain(PLACE.matchId))
  })

  test("when the API says that there is no such match", async () => {
    const client = openApp()
    await readMatch(client)
    await act(async () => {
      client.setQueryData(matchQuery(PLACE).queryKey, null)
      await settle()
    })

    await waitFor(async () => expect(await openedAgain()).toBeNull())
  })

  test.each([
    ["no longer serves the group", (client: QueryClient) => client.setQueryData(["groups", SLUG], null)],
    ["forbids it", (client: QueryClient) => refuse(client, 403)],
  ])("when the API %s", async (_, change) => {
    const client = openApp()
    await readMatch(client)
    await act(async () => {
      await change(client)
      await settle()
    })

    await waitFor(async () => expect(await openedAgain()).toBeNull())
  })

  test("when the group leaves the list of the person", async () => {
    const client = openApp()
    await readMatch(client)
    await act(async () => {
      client.setQueryData(ACCESS_QUERY_KEY, { status: "signed_in", account: ACCOUNT.user, groups: [] })
      await settle()
    })

    await waitFor(async () => expect(await everything()).not.toContain(PLACE.matchId))
  })
})

async function refuse(client: QueryClient, status: number) {
  await client
    .fetchQuery({ queryKey: ["groups", SLUG, "sessions", "attendance", PLACE.sessionId], queryFn: () => Promise.reject(new ApiError(status, "forbidden")), retry: false })
    .catch(() => {})
}

test("with the shell off nothing is kept, and what there was goes away when the app opens, except what waits", async () => {
  await readMatch(openApp())
  await leaveCommand()
  cleanup()
  vi.stubEnv("OFFLINE_SHELL", "off")
  await readMatch(openApp())
  const kept = await everything()

  expect(kept).toContain(goal.clientEventId)
  expect(kept).toContain('["snapshots",[]]')
  expect(kept).toContain('["device",[]]')
})
