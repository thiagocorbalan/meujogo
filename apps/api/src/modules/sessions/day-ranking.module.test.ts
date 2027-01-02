import { dayRankingSchema, type DayRanking } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RunningMatch, at, eventIdOf } from "../../testing/running-match.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  TONIGHT,
  UNKNOWN_ID,
  type StoredPlayer,
} from "../../testing/sessions-night.js"
import {
  DAY_RANKING_READER,
  type DayRankingReader,
} from "./application/ports/day-ranking-reader.js"
import { toClock } from "./application/match-clock.js"
import type { SessionRef } from "./application/session-ref.js"

const [GOAL, CHANGE, PAUSE] = [eventIdOf(1), eventIdOf(2), eventIdOf(3)]

let night: SessionsNight

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  readRankingFromStore()
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

function readRankingFromStore() {
  const { store } = night
  const reader = night.app.get<DayRankingReader>(DAY_RANKING_READER, {
    strict: false,
  })
  const isIn = (ref: SessionRef) => (row: SessionRef) =>
    row.groupId === ref.groupId && row.sessionId === ref.sessionId
  vi.spyOn(reader, "listSessionStays").mockImplementation(async (ref) =>
    store.tables.participations.filter(isIn(ref))
  )
  vi.spyOn(reader, "listSessionPauses").mockImplementation(async (ref) => {
    const matches = store.tables.matches.filter(isIn(ref))
    return new Map(
      matches.map((match) => [match.id, toClock(match).pauses] as const)
    )
  })
  vi.spyOn(reader, "listSessionEvents").mockImplementation(async (ref) => {
    const rows = store.tables.events
      .filter(isIn(ref))
      .filter(({ event }) => !event.isVoided)
    return new Map(
      rows.map(({ matchId }) => [
        matchId,
        rows.filter((row) => row.matchId === matchId).map(({ event }) => event),
      ])
    )
  })
}

const read = (account: string | null = "pedro", where = {}) =>
  night.send(account, "GET", "/ranking", undefined, where)

function rankingIn(response: { status: number; body: unknown }): DayRanking {
  expect(response.status).toBe(200)
  expect(dayRankingSchema.parse(response.body)).toEqual(response.body)
  return response.body as DayRanking
}

const winnersIn = (titles: DayRanking["titles"]) =>
  titles.map(({ type, winners }) => [
    type,
    ...winners.map(({ player, value }) => [player.id, value]),
  ])

function change(playerId: string, changes: Partial<StoredPlayer>) {
  const { tables } = night.store
  tables.players = tables.players.map((player) =>
    player.id === playerId ? { ...player, ...changes } : player
  )
}

/** One match, won by the first team by a goal of its first player. */
async function closedNight() {
  const { teamIds } = night.drawTeams()
  const [winners = "", losers = ""] = teamIds
  await night.play([winners, losers], winners)
  expect((await night.closeSession()).status).toBe(200)
  const [scorer = "", ...mates] = night.membersOf(winners)
  return { winners, losers, scorer, mates }
}

describe("the ranking of the day (UC-23)", () => {
  it("answers who scored and who played for the champion, and publishes nothing", async () => {
    const { winners, scorer, mates } = await closedNight()
    change(scorer, { userId: "pedro", avatarKey: "pedro.webp" })
    night.store.published = []
    const saved = structuredClone(night.store.tables)

    const { scorers, champions, titles, ...others } = rankingIn(await read())

    expect(scorers).toEqual([
      {
        player: {
          ...{ id: scorer, name: "Amarelo 0", nickname: null, elo: 1216 },
          ...{ position: "outfield", type: "regular", isMe: true },
          avatarUrl: "https://api.test/uploads/pedro.webp",
        },
        ...{ position: 1, goals: 1, penaltyGoals: 0, matches: 1, wins: 1 },
      },
    ])
    expect(others).toEqual({
      ...{ assists: [], penalties: [], ownGoals: [] },
      championPhotoUrl: null,
    })
    expect(winnersIn(titles)).toEqual([
      ["night_champion", ...[scorer, ...mates].map((id) => [id, 1])],
      ["top_scorer", [scorer, 1]],
      ["rising_elo", [scorer, 16]],
    ])
    expect(
      champions.map(({ teamId, players }) => [
        teamId,
        ...players.map(({ id }) => id),
      ])
    ).toEqual([[winners, scorer, ...mates]])
    expect(night.store.tables).toEqual(saved)
    expect(night.store.published).toEqual([])
  })

  it("has the co-champions and empty lists in a night without goals", async () => {
    const { teamIds } = night.drawTeams({}, 2)
    await night.play(teamIds)
    await night.closeSession()

    const { champions, titles, ...lists } = rankingIn(await read())

    expect(champions.map(({ teamId }) => teamId)).toEqual(teamIds)
    expect(lists).toEqual({
      ...{ scorers: [], assists: [], penalties: [], ownGoals: [] },
      championPhotoUrl: null,
    })
    expect(titles.map(({ type }) => type)).toEqual(["night_champion"])
    expect(titles[0]?.winners).toHaveLength(6)
  })

  it("charges each goalkeeper only what went in while in the goal, in a match with a pause (RN-225)", async () => {
    const match = await RunningMatch.start(night)
    const [keeper = ""] = match.keepers
    const spare = night.register("Spare", { position: "goalkeeper" })
    night.answered(spare, "confirmed")
    let goals = 0
    /** The clock of the server is ahead of the played time by the pause. */
    const goalAt = async (team: number, playedS: number, pausedS = 0) => {
      vi.setSystemTime(at(playedS + pausedS))
      const id = eventIdOf(10 + ++goals)
      const { status } = await match.score(match.player(team), id, { playedS })
      expect(status).toBe(200)
    }
    await goalAt(0, 50)
    await goalAt(0, 55)
    await goalAt(1, 60)
    vi.setSystemTime(at(100))
    const pause = { clientEventId: PAUSE, playedS: 100 }
    await match.send("ana", "POST", "/pause", pause)
    vi.setSystemTime(at(400))
    const end = { ...pause, pausedForS: 300 }
    expect((await match.send("ana", "POST", "/resume", end)).status).toBe(200)
    vi.setSystemTime(at(420))
    const change = { playedS: 120, outPlayerId: keeper }
    await match.changeGoalkeeper(spare, CHANGE, change)
    await goalAt(1, 150, 300)
    await goalAt(1, 160, 300)
    vi.setSystemTime(at(500))
    await match.finish()
    await night.closeSession()

    const { titles } = rankingIn(await read())

    expect(winnersIn(titles)).toContainEqual(["best_goalkeeper", [keeper, 1]])
    expect(winnersIn(titles)).toContainEqual([
      ...["top_scorer", [match.player(1), 3]],
    ])
  })

  it("has the address of the photo of the champion, which changes with it and hides the key (RN-242)", async () => {
    await closedNight()
    const urlWith = async (championPhotoKey: string) => {
      const { tables } = night.store
      tables.sessions = tables.sessions.map((session) => ({
        ...{ ...session, championPhotoKey },
      }))
      return rankingIn(await read()).championPhotoUrl
    }

    const first = await urlWith("first.webp")

    expect(first).toMatch(
      new RegExp(
        `^https://api\\.test/groups/racha/sessions/${TONIGHT}/champion-photo\\?v=[\\w-]{16}$`
      )
    )
    expect(first).not.toContain("first")
    expect(await urlWith("first.webp")).toBe(first)
    expect(await urlWith("second.webp")).not.toBe(first)
  })

  it("moves the title as soon as an event is voided (RN-003)", async () => {
    await closedNight()
    const { tables } = night.store
    tables.events = tables.events.map(({ event, ...row }) => ({
      ...{ ...row, event: { ...event, isVoided: true } },
    }))

    const { scorers, titles } = rankingIn(await read())

    expect(scorers).toEqual([])
    expect(titles.map(({ type }) => type)).toEqual([
      ...["night_champion", "rising_elo"],
    ])
  })

  it("counts the goal and ignores the assist of who has no stay after an undone substitution", async () => {
    const match = await RunningMatch.start(night)
    const [scorer, leaving] = [match.player(0, 0), match.player(0, 1)]
    const entering = String(night.queue()[0])
    vi.setSystemTime(at(60))
    await match.score(scorer, GOAL)
    await match.substitute(leaving, entering, CHANGE, { type: "temporary" })
    const body = { assistPlayerId: entering }
    await match.send("mila", "PUT", `/events/${GOAL}/assist`, body)
    expect((await match.undo(CHANGE)).status).toBe(200)
    await match.finish()
    await night.closeSession()
    const { events, participations } = night.store.tables
    expect(events[0]?.event.relatedPlayerId).toBe(entering)
    expect(participations.map(({ playerId }) => playerId)).not.toContain(
      entering
    )

    const { scorers, assists } = rankingIn(await read())

    expect(scorers).toMatchObject([{ player: { id: scorer }, goals: 1 }])
    expect(assists).toEqual([])
  })

  it("shows who was removed without a photo, and never the attributes or the e-mail (RN-216, RN-235)", async () => {
    const { scorer } = await closedNight()
    change(scorer, {
      ...{ name: "Jogador removido", nickname: null, avatarKey: null },
      ...{ userId: null, registration: "inactive", removedAt: NOON },
    })

    const response = await read()

    expect(rankingIn(response).scorers[0]?.player).toMatchObject({
      ...{ id: scorer, name: "Jogador removido" },
      ...{ nickname: null, avatarUrl: null, isMe: false },
    })
    expect(JSON.stringify(response.body)).not.toMatch(
      /"(skill|pace|fieldPosition|attributesRatedAt|userId|email)"|@/
    )
  })
})

describe("who reads the ranking, and when", () => {
  it.each(["pedro", "mila", "ana", "olga"])("answers %s", async (account) => {
    await closedNight()

    expect(rankingIn(await read(account)).scorers).toHaveLength(1)
  })

  it.each([
    [null, 401, "unauthenticated"],
    ["stranger", 404, "not_found"],
  ])("answers %s with %i", async (account, status, code) => {
    await closedNight()

    expect(await read(account)).toMatchObject({ status, body: { code } })
  })

  it("finds no session of another group", async () => {
    await closedNight()
    night.schedule(ANOTHER_SESSION, { status: "closed", groupId: "other" })

    for (const where of [
      { slug: "other", sessionId: TONIGHT },
      { slug: "racha", sessionId: ANOTHER_SESSION },
      { slug: "racha", sessionId: UNKNOWN_ID },
      { slug: "racha", sessionId: "tonight" },
    ]) {
      expect(await read("olga", where)).toMatchObject({
        status: 404,
        body: { code: "not_found" },
      })
    }
  })

  it.each(["in_progress", "canceled"] as const)(
    "refuses a session that is %s",
    async (status) => {
      night.turnInto(status)

      expect(await read()).toEqual({
        status: 409,
        body: {
          code: "session_not_closed",
          message: "Esta sessão ainda não foi encerrada.",
        },
      })
    }
  )
})
