import {
  closingPreviewSchema,
  sessionSchema,
  type ClosingPreview,
  type Session,
  type SessionResult,
} from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ACCOUNT_GAMES, type AccountGames } from "../../kernel/account-games.js"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  TONIGHT,
  UNKNOWN_ID,
} from "../../testing/sessions-night.js"

let night: SessionsNight
let store: InMemoryAttendance
let teamIds: string[]
let keepers: string[]
let queued: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const close = (account = "ana", where = {}) =>
  night.send(account, "POST", "/close", undefined, where)
const preview = (account = "ana", where = {}) =>
  night.send(account, "GET", "/closing-preview", undefined, where)

function draw(teamCount = 3) {
  const config = { leftoverPolicy: "substitution_only" } as const
  ;({ teamIds, keepers, queued } = night.drawTeams(config, teamCount))
}

function planOnly(plannedMatches: number) {
  store.tables.sessions = store.tables.sessions.map((session) => ({
    ...session,
    plannedMatches,
  }))
}

function resultIn(response: { status: number; body: unknown }): SessionResult {
  expect(response.status).toBe(200)
  expect(sessionSchema.parse(response.body)).toEqual(response.body)
  const { status, result } = response.body as Session
  expect(status).toBe("closed")
  if (!result) throw new Error("No result")
  return result
}

function previewIn(response: {
  status: number
  body: unknown
}): ClosingPreview {
  expect(response.status).toBe(200)
  expect(closingPreviewSchema.parse(response.body)).toEqual(response.body)
  return response.body as ClosingPreview
}

const eloOf = (playerId: string | undefined) =>
  store.tables.players.find(({ id }) => id === playerId)?.elo

const MATCH_IN_PROGRESS = { status: 409, body: { code: "match_in_progress" } }

describe("closing the session (UC-21)", () => {
  it("saves the standings, the champion and the ELO of who played", async () => {
    draw()
    await night.play(teamIds.slice(0, 2), teamIds[0])

    const result = resultIn(await close())

    const [winners = "", losers = "", idle] = teamIds
    expect(result.champions).toEqual([winners])
    expect(result.standings).toEqual([
      {
        ...{ teamId: winners, position: 1, points: 3, matches: 1 },
        ...{ wins: 1, draws: 0, losses: 0 },
        ...{ goalsFor: 1, goalsAgainst: 0, goalDifference: 1 },
      },
      expect.objectContaining({ teamId: idle, position: 2, matches: 0 }),
      expect.objectContaining({ teamId: losers, position: 3, losses: 1 }),
    ])
    expect(result.closedAt).toBe(NOON.toISOString())

    const changes = result.elo.map(({ id, before, after, delta }) => [
      ...[id, before, after, delta],
    ])
    expect(changes).toEqual([
      ...night.membersOf(winners).map((id) => [id, 1200, 1216, 16]),
      ...night.membersOf(losers).map((id) => [id, 1200, 1184, -16]),
    ])
    expect(night.membersOf(winners).map(eloOf)).toEqual([1216, 1216, 1216])
    expect(keepers.map(eloOf)).toEqual([1200, 1200])
  })

  it("adds up what each match gives over the ELO of the start of the night (RN-111)", async () => {
    draw()
    const [winners = "", ...losers] = teamIds
    await night.play([winners, losers[0]], winners)
    await night.play([winners, losers[1]], winners)

    resultIn(await close())

    expect(eloOf(night.membersOf(winners)[0])).toBe(1232)
  })

  it("has co-champions when the night ends even (RN-102)", async () => {
    draw(2)
    await night.play(teamIds)

    const { champions, elo } = resultIn(await close())

    expect(champions).toEqual(teamIds)
    expect(elo.map(({ delta }) => delta)).toEqual([0, 0, 0, 0, 0, 0])
  })

  it("saves what the preview showed", async () => {
    draw()
    await night.play(teamIds.slice(0, 2), teamIds[1])
    await night.play(teamIds.slice(1, 3))

    const { standings, champions } = previewIn(await preview("ana"))
    const saved = resultIn(await close())

    expect(saved.standings).toEqual(standings)
    expect(saved.champions).toEqual(champions)
  })

  it("is what every member reads later, without who is not rated", async () => {
    draw()
    store.tables.players = store.tables.players.map((player) =>
      player.id === night.membersOf(String(teamIds[0]))[0]
        ? { ...player, userId: "pedro" }
        : player
    )
    await night.play(teamIds.slice(0, 2), teamIds[0])
    const closed = resultIn(await close())

    const read = await night.send("pedro", "GET", "")

    expect(resultIn(read).standings).toEqual(closed.standings)
    expect(resultIn(read).elo.filter(({ isMe }) => isMe)).toHaveLength(1)
    expect(JSON.stringify(read.body)).not.toMatch(
      /"(unratedPlayers|attributesRatedAt|skill|pace|fieldPosition|userId)"/
    )
  })

  it("does not wait for a rotation that is pending", async () => {
    ;({ teamIds } = night.drawTeams({}, 2))
    await night.play(teamIds, teamIds[0])
    const { body } = await night.send("ana", "GET", "/next-match")
    expect(body.step).toBe("leaving")

    resultIn(await close())
  })

  it("lets who played delete the account (RN-239)", async () => {
    draw()
    const [playerId] = night.membersOf(String(teamIds[0]))
    store.tables.players = store.tables.players.map((player) =>
      player.id === playerId ? { ...player, userId: "pedro" } : player
    )
    const games = night.app.get<AccountGames>(ACCOUNT_GAMES, { strict: false })
    const isPlaying = () => store.run(() => games.isPlaying("pedro"))
    await night.play(teamIds.slice(0, 2), teamIds[0])
    await expect(isPlaying()).resolves.toBe(true)

    resultIn(await close())

    await expect(isPlaying()).resolves.toBe(false)
  })
})

describe("closing it only once (RN-100)", () => {
  it.each(["saveStandings", "saveElo", "applyElo", "closeSession"] as const)(
    "saves nothing when %s fails, and works later",
    async (step) => {
      draw()
      await night.play(teamIds.slice(0, 2), teamIds[0])
      const before = structuredClone(store.tables)

      store.failOn = step
      expect((await close()).status).toBe(500)
      expect(store.tables).toEqual(before)

      store.failOn = null
      expect(resultIn(await close()).champions).toEqual([teamIds[0]])
    }
  )

  it("answers what was saved to who asks again, also a moderator before the limit", async () => {
    draw()
    await night.play(teamIds.slice(0, 2), teamIds[0])
    const first = resultIn(await close())
    const saved = structuredClone(store.tables)
    vi.setSystemTime(NOON.getTime() + 60_000)

    const again = resultIn(await close("mila"))

    expect(again).toEqual(first)
    expect(store.tables).toEqual(saved)
  })

  it("applies the ELO once when two ask at the same time", async () => {
    draw()
    await night.play(teamIds.slice(0, 2), teamIds[0])

    const [one, other] = await Promise.all([close("ana"), close("olga")])

    expect(resultIn(one)).toEqual(resultIn(other))
    expect(store.tables.eloChanges).toHaveLength(6)
    expect(eloOf(night.membersOf(String(teamIds[0]))[0])).toBe(1216)
  })
})

describe("who can close it, and when", () => {
  it("is the moderator only after the last planned match (RN-105)", async () => {
    draw()
    planOnly(2)
    await night.play(teamIds.slice(0, 2), teamIds[0])
    const refused = {
      status: 403,
      body: {
        code: "only_admin_before_limit",
        message: "Só o admin encerra antes da última partida.",
      },
    }
    expect(await preview("mila")).toEqual(refused)
    expect(await close("mila")).toEqual(refused)

    await night.play(teamIds.slice(1, 3), teamIds[1])
    previewIn(await preview("mila"))
    resultIn(await close("mila"))
  })

  it.each([
    [null, 401, "unauthenticated"],
    ["pedro", 403, "forbidden"],
    ["stranger", 404, "not_found"],
  ])("answers %s with %i", async (account, status, code) => {
    draw()
    await night.play(teamIds.slice(0, 2), teamIds[0])

    for (const [method, path] of [
      ["GET", "/closing-preview"],
      ["POST", "/close"],
    ] as const) {
      expect(await night.send(account, method, path)).toMatchObject({
        status,
        body: { code },
      })
    }
  })

  it("finds no session of another group", async () => {
    draw()
    await night.play(teamIds.slice(0, 2), teamIds[0])
    night.schedule(ANOTHER_SESSION, {
      status: "in_progress",
      groupId: "other",
    })
    const before = structuredClone(store.tables)

    for (const where of [
      { slug: "other", sessionId: TONIGHT },
      { slug: "racha", sessionId: ANOTHER_SESSION },
      { slug: "racha", sessionId: UNKNOWN_ID },
    ]) {
      expect(await preview("olga", where)).toMatchObject({ status: 404 })
      expect(await close("olga", where)).toMatchObject({ status: 404 })
    }
    expect(store.tables).toEqual(before)
  })

  it("waits for the match that is played", async () => {
    draw()
    await night.send("mila", "POST", "/matches", {
      teamAId: teamIds[0],
      teamBId: teamIds[1],
    })

    expect(await preview()).toMatchObject(MATCH_IN_PROGRESS)
    expect(await close()).toMatchObject(MATCH_IN_PROGRESS)
  })

  it("waits for the tiebreak that a correction asked for, and closes once it is chosen", async () => {
    draw()
    const [teamId = "", other] = teamIds
    const matchId = await night.play([teamId, other], teamId)
    const goal = store.tables.events[0]?.event.clientEventId
    const path = `/matches/${matchId}`
    await night.send("ana", "DELETE", `${path}/events/${String(goal)}`)
    const participations = structuredClone(store.tables.participations)

    expect(await preview()).toMatchObject(MATCH_IN_PROGRESS)
    expect(await close()).toMatchObject(MATCH_IN_PROGRESS)

    const endedAt = NOON.toISOString()
    const choice = { action: "advance", teamId, endedAt }
    await night.send("mila", "POST", `${path}/tiebreak`, choice)
    expect(resultIn(await close()).champions).toEqual([teamId, other])
    expect(store.tables.participations).toEqual(participations)
  })
})

describe("who is not rated yet (RN-221)", () => {
  const RATED = { attributesRatedAt: NOON }

  /** The only one of the first team who can be rated and is not. */
  async function playedByUnrated(): Promise<string> {
    draw()
    const [unrated = "", inactive = "", removed = ""] = night.membersOf(
      String(teamIds[0])
    )
    // The goalkeepers use no attributes, and the queued one did not play.
    const notRated = [unrated, inactive, removed, ...keepers, queued]
    store.tables.players = store.tables.players.map((player) => ({
      ...player,
      ...(!notRated.includes(player.id) && RATED),
      ...(player.id === inactive && { registration: "inactive" }),
      ...(player.id === removed && { removedAt: NOON }),
    }))
    await night.play(teamIds.slice(0, 2), teamIds[0])
    return unrated
  }

  const idsIn = ({ unratedPlayers }: ClosingPreview) =>
    unratedPlayers?.map(({ id }) => id)

  it.each(["ana", "olga"])(
    "tells %s who played, before and after closing",
    async (account) => {
      const unrated = await playedByUnrated()
      expect(idsIn(previewIn(await preview(account)))).toEqual([unrated])

      const { standings, champions } = resultIn(await close())
      const after = previewIn(await preview(account))

      expect(idsIn(after)).toEqual([unrated])
      expect(after).toMatchObject({ standings, champions })
    }
  )

  it("does not tell the moderator that there is such a list", async () => {
    await playedByUnrated()
    planOnly(1)

    expect(previewIn(await preview("mila"))).not.toHaveProperty(
      "unratedPlayers"
    )
    await close()
    expect(previewIn(await preview("mila"))).not.toHaveProperty(
      "unratedPlayers"
    )
  })

  it("empties once everyone is rated, and the saved standings stay", async () => {
    await playedByUnrated()
    const { standings } = resultIn(await close())
    store.tables.events = []
    store.tables.players = store.tables.players.map((player) => ({
      ...player,
      ...RATED,
    }))

    expect(previewIn(await preview())).toMatchObject({
      standings,
      unratedPlayers: [],
    })
  })
})
