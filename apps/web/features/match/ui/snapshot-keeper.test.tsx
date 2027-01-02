import { IDBFactory } from "fake-indexeddb"
import { act, cleanup, waitFor } from "@testing-library/react"
import { QueryClient } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { AttendanceResponse, Match } from "@meujogo/shared"
import { ApiError } from "../../../lib/api-client"
import { received } from "../../../lib/device-clock"
import { ACCESS_QUERY_KEY } from "../../../lib/query-client"
import { isInDoubt } from "../../../lib/server-clock"
import { settle } from "../../access/test-support"
import { groupsAs, renderSignedIn, SESSION as ACCOUNT } from "../../group-shell/testing"
import { playerOf, refusal, SLUG, stubApi } from "../../players/test-support"
import { attendanceQuery, confirmReader } from "../../sessions/attendance-queries"
import { rankingOf } from "../../sessions/day-ranking-testing"
import { dayRankingKey } from "../../sessions/session-keys"
import { sessionQuery } from "../../sessions/session-queries"
import { createDeviceCommandQueue } from "../adapters/device-command-queue"
import { activeAccount, setActiveAccount } from "../adapters/device-snapshots"
import { keptCommands } from "./kept-commands"
import { matchQuery } from "./match-queries"
import { restoreMatch } from "./match-snapshots"
import { SnapshotEraser } from "./snapshot-eraser"
import { SnapshotKeeper } from "./snapshot-keeper"
import { ENDED, goalOf, matchWith, PLACE, PLAYERS, SESSION } from "./testing"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

const NOW = Date.UTC(2031, 0)
const HOUR_MS = 60 * 60 * 1000
const PHOTO = "https://fotos.example/ana.jpg"

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date", "performance"] })
  vi.stubGlobal("indexedDB", followedDevice())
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
  return renderSignedIn(<><SnapshotEraser /><SnapshotKeeper /></>, { role }).queryClient
}

async function readMatch(client: QueryClient, match = withPhoto(), place = PLACE) {
  await act(async () => {
    client.setQueryData(sessionQuery(place.slug, place.sessionId).queryKey, { ...SESSION, changeover: null })
    client.setQueryData(attendanceQuery(place.slug, place.sessionId).queryKey, ATTENDANCE)
    client.setQueryData(matchQuery(place).queryKey, received(match))
    await settle()
  })
  await written()
}

/** What was asked of the device and has no answer yet. */
let asked: Set<object>

function followedDevice(): IDBFactory {
  asked = new Set()
  const pending = asked
  const factory = new IDBFactory()
  const open = factory.open.bind(factory)
  factory.open = (...address) => {
    const request = open(...address)
    pending.add(request)
    request.addEventListener("error", () => pending.delete(request))
    request.addEventListener("success", () => {
      pending.delete(request)
      const database = request.result
      const start = database.transaction.bind(database)
      database.transaction = (...scope) => {
        const transaction = start(...scope)
        pending.add(transaction)
        for (const end of ["complete", "abort"]) transaction.addEventListener(end, () => pending.delete(transaction))
        return transaction
      }
    })
    return request
  }
  return factory
}

/**
 * The app writes one thing after the other, with nothing but promises in between: after a whole turn with nothing asked
 * of the device, there is nothing left to write.
 */
async function written() {
  do await new Promise((resolve) => setTimeout(resolve))
  while (asked.size > 0)
}

const openedAgain = () => restoreMatch(new QueryClient(), PLACE)

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve) => {
    const request = indexedDB.open("meujogo-match")
    request.onsuccess = () => resolve(request.result)
  })
}

async function stored(): Promise<[string, unknown[]][]> {
  const database = await openDatabase()
  const stores = await Promise.all(
    [...database.objectStoreNames].map(
      (name) =>
        new Promise<[string, unknown[]]>((resolve) => {
          const request = database.transaction(name).objectStore(name).getAll()
          request.onsuccess = () => resolve([name, request.result])
        })
    )
  )
  database.close()
  return stores
}

const everything = async () => JSON.stringify(await stored())

/** `match.teams.a.players[].name`, for each value that is not an object. */
function pathsOf(value: unknown, path = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((one) => pathsOf(one, `${path}[]`))
  if (typeof value !== "object" || value === null) return [path]
  return Object.entries(value).flatMap(([key, one]) => pathsOf(one, path ? `${path}.${key}` : key))
}

const goal = { type: "goal", clientEventId: "99999999-9999-4999-8999-000000000101", playedS: 60, seenPauses: [], playerId: PLAYERS.ANA.id, isPenalty: false } as const
const leaveCommand = () =>
  createDeviceCommandQueue({ accountId: ACCOUNT.user.id, ...PLACE }).append({ command: goal, givenAtMs: 0, givenAtWallMs: Date.now() })

describe("a match that was read", () => {
  test("opens again, with the score, the rules and who can come in", async () => {
    await readMatch(openApp())
    const snapshot = await openedAgain()

    expect(snapshot?.match.score).toEqual({ a: 1, b: 0 })
    expect(snapshot?.session.config).toMatchObject({ assistsEnabled: true, goalkeeperMode: SESSION.config.goalkeeperMode, fieldPlayersPerTeam: SESSION.config.fieldPlayersPerTeam })
    expect(snapshot?.attendance?.players.map(({ name }) => name)).toEqual(["Bia"])
    expect(snapshot?.group).toMatchObject({ slug: SLUG, role: "admin" })
  })

  test("leaves on the device no e-mail, photo address, attribute of a player or secret of the session", async () => {
    const client = openApp()
    const championPhotoUrl = `https://api.example/groups/${SLUG}/sessions/${PLACE.sessionId}/champion-photo?v=1`
    client.setQueryData(dayRankingKey(SLUG, PLACE.sessionId), rankingOf({ championPhotoUrl }))
    await readMatch(client)
    const kept = await everything()

    expect(kept).toContain("Bia")
    expect(kept).not.toMatch(/@|https?:|avatars?\/|champion|skill|fieldPosition|"pace"|token|cookie/)
  })

  test("leaves only what the screen of the match shows", async () => {
    const match = withPhoto()
    const pause = { clientEventId: goal.clientEventId, pausedAt: match.startedAt, resumedAt: null }
    await readMatch(openApp(), { ...match, pauses: [pause], reservedGoalkeeperIds: [PLAYERS.ANA.id], voidedEventIds: [goal.clientEventId] })
    const [snapshot] = new Map(await stored()).get("snapshots") ?? []
    const team = (side: string) => [
      ...["id", "name", "colorName", "colorHex"].map((key) => `match.teams.${side}.${key}`),
      ...["id", "name", "nickname", "position", "role"].map((key) => `match.teams.${side}.players[].${key}`),
    ]

    expect([...new Set(pathsOf(snapshot))].sort()).toEqual(
      [
        "accountId",
        "matchId",
        ...["id", "slug", "name", "role"].map((key) => `group.${key}`),
        ...["id", "number", "status", "startedAt", "endedAt", "endedBy", "durationMin", "advancingTeamId", "canReopen", "undoableEventId"].map((key) => `match.${key}`),
        ...["serverNow", "lastFinishedAt", "receivedAtWallMs", "score.a", "score.b", "reservedGoalkeeperIds[]", "voidedEventIds[]"].map((key) => `match.${key}`),
        ...team("a"),
        ...team("b"),
        ...["playerId", "teamId", "role", "enteredAtS", "leftAtS"].map((key) => `match.participations[].${key}`),
        ...["id", "name", "nickname", "position"].map((key) => `match.people[].${key}`),
        ...["clientEventId", "pausedAt", "resumedAt"].map((key) => `match.pauses[].${key}`),
        ...["id", "type", "minuteS", "teamId", "playerId", "recordedByMe", "isPenalty", "relatedPlayerId"].map((key) => `match.events[].${key}`),
        ...["id", "startsAt", "status", "matchFormat", "plannedMatches"].map((key) => `session.${key}`),
        ...["assistsEnabled", "goalkeeperMode", "fieldPlayersPerTeam"].map((key) => `session.config.${key}`),
        ...["id", "name", "colorName", "colorHex", "position"].map((key) => `session.teams[].${key}`),
        ...["id", "number", "status", "teamAId", "teamBId", "advancingTeamId", "score.a", "score.b"].map((key) => `session.matches[].${key}`),
        ...["id", "name", "nickname", "position", "status", "queuePosition", "teamId", "isActive"].map((key) => `players[].${key}`),
      ].sort()
    )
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

  test.each([5 * 60_000, -5 * 60_000])("only tells the time until the server answers, with the clock on the wall %i ms ahead", async (aheadMs) => {
    await readMatch(openApp())
    vi.setSystemTime(NOW + aheadMs)
    const { match } = (await openedAgain())!

    expect(isInDoubt(match, { ms: performance.now(), wallMs: Date.now() })).toBe(true)
  })

  test("does not open once it is too old", async () => {
    await readMatch(openApp())
    vi.setSystemTime(NOW + 25 * HOUR_MS)

    expect(await openedAgain()).toBeNull()
  })
})

test.each([
  ["another group", { slug: "outro" }],
  ["another session", { sessionId: PLAYERS.ANA.id }],
  ["another match", { matchId: PLAYERS.ANA.id }],
])("does not open at the address of %s", async (_, place) => {
  await readMatch(openApp())

  expect(await restoreMatch(new QueryClient(), { ...PLACE, ...place })).toBeNull()
})

async function putSnapshot(snapshot: object) {
  const database = await openDatabase()
  database.transaction("snapshots", "readwrite").objectStore("snapshots").put(snapshot)
  database.close()
  await written()
}

test("opens when an older version of the app kept it without the format, as one of many short matches", async () => {
  await readMatch(openApp())
  const [snapshot] = (new Map(await stored()).get("snapshots") ?? []) as { session: object }[]
  const { matchFormat, ...session } = snapshot!.session as { matchFormat?: string }
  expect(matchFormat).toBe("short")
  await putSnapshot({ ...snapshot, session })
  const restored = await openedAgain()

  expect(restored?.match.score).toEqual({ a: 1, b: 0 })
  expect(restored?.session.matchFormat).toBe("short")
})

test("opens a single match of 90 minutes, with the time that it lasts", async () => {
  const client = openApp()
  await readMatch(client, withPhoto({ ...matchWith([]), durationMin: 90 }))
  await act(async () => {
    client.setQueryData(sessionQuery(PLACE.slug, PLACE.sessionId).queryKey, { ...SESSION, matchFormat: "single", plannedMatches: 1, changeover: null })
    await settle()
  })
  await written()
  const restored = await openedAgain()

  expect(restored?.match.durationMin).toBe(90)
  expect(restored?.session).toMatchObject({ matchFormat: "single", plannedMatches: 1 })
})

test("opens when a newer version of the app kept more in it", async () => {
  await readMatch(openApp())
  const [snapshot] = new Map(await stored()).get("snapshots") ?? []
  await putSnapshot({ ...(snapshot as object), weather: "rain" })

  expect((await openedAgain())?.match.score).toEqual({ a: 1, b: 0 })
})

describe("is thrown away", () => {
  test("when it is broken, and does not open", async () => {
    await readMatch(openApp())
    await putSnapshot({ accountId: "u1", matchId: PLACE.matchId, match: { score: 9 } })

    expect(await openedAgain()).toBeNull()
    expect(await everything()).not.toContain(PLACE.matchId)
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

  test("of anybody, when the API says that nobody is signed in", async () => {
    const client = openApp()
    await readMatch(client)
    await setActiveAccount("u2")
    await act(async () => {
      client.setQueryData(ACCESS_QUERY_KEY, { status: "signed_out" })
      await settle()
    })

    await waitFor(async () => expect(await everything()).not.toContain(PLACE.matchId))
    expect(await activeAccount()).toBeNull()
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

  test("and not kept again from the memory after the API forbids it", async () => {
    const client = openApp()
    await readMatch(client)
    await act(async () => {
      await refuse(client, 403)
      client.setQueryData(sessionQuery(PLACE.slug, PLACE.sessionId).queryKey, { ...SESSION, changeover: null })
      await settle()
    })
    await written()

    expect(await openedAgain()).toBeNull()
  })

  test("when the API says that there is no such session", async () => {
    const client = openApp()
    await readMatch(client)
    await act(async () => {
      client.setQueryData(sessionQuery(PLACE.slug, PLACE.sessionId).queryKey, null)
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

describe("once the API refuses who can come in", () => {
  const list = attendanceQuery(PLACE.slug, PLACE.sessionId)
  const attendance = `GET /groups/${SLUG}/sessions/${PLACE.sessionId}/attendance`
  const session = `GET /groups/${SLUG}/sessions/${PLACE.sessionId}`

  async function readRefused(client: QueryClient) {
    stubApi({ [attendance]: () => refusal(404, "not_found", "Não encontramos."), [session]: () => Response.json(SESSION) })
    await act(async () => {
      await client.fetchQuery({ ...list, staleTime: 0 }).catch(() => {})
      await settle()
    })
    await written()
  }

  test("the match opens without them", async () => {
    const client = openApp()
    await readMatch(client)
    await readRefused(client)
    const snapshot = await openedAgain()

    expect(snapshot?.match.score).toEqual({ a: 1, b: 0 })
    expect(snapshot?.attendance).toBeNull()
    expect(await everything()).not.toContain("Bia")
  })

  test("the match opens without them also when it was another account that signed in", async () => {
    const client = openApp()
    await readMatch(client)
    auth.getSession.mockResolvedValue({ data: { ...ACCOUNT, user: { ...ACCOUNT.user, id: "u2" } }, error: null })
    stubApi({ "GET /groups": () => new Promise<Response>(() => {}) })
    confirmReader(client, PLACE, ACCOUNT.user.id, "").catch(() => {})
    await act(settle)
    await written()

    expect((await openedAgain())?.attendance).toBeNull()
  })

  test("the match still names who came in by what waits to be sent", async () => {
    const client = openApp()
    await readMatch(client)
    const ana = { ...PLAYERS.ANA, status: "confirmed" as const, queuePosition: null, teamId: matchWith([]).teams.a.id, isActive: true }
    const bia = { ...RATED, id: "55555555-5555-4555-8555-000000000001", status: "queued" as const, queuePosition: 1 }
    client.setQueryData(list.queryKey, { ...ATTENDANCE, players: [ana, bia] })
    auth.getSession.mockImplementation(() => new Promise(() => {}))
    const commands = keptCommands(client, PLACE, ACCOUNT.user.id)
    await waitFor(() => expect(commands.getQueueStatus()).toBe("ready"))
    commands.submit({ type: "substitution", outPlayerId: PLAYERS.ANA.id, inPlayerId: bia.id, reason: "none", isTemporary: true })
    expect(commands.getPending()).toHaveLength(1)
    await readRefused(client)
    const snapshot = await openedAgain()

    expect(snapshot?.attendance).toBeNull()
    expect(snapshot?.match.people.map(({ name }) => name)).toContain("Bia")
  })
})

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
