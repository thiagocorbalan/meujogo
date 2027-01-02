import { Global, Module } from "@nestjs/common"
import { Test, type TestingModule } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import { and, asc, eq, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { randomUUID } from "node:crypto"
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { DatabaseTransactions } from "../../db/database-transactions.js"
import { DATABASE, DATABASE_CASING, type Database } from "../../db/database.js"
import * as schema from "../../db/schema/index.js"
import { ADMIN_THROTTLERS } from "../../http/admin-throttler.guard.js"
import { AUTHENTICATE_REQUEST } from "../../kernel/authenticate-request.js"
import { AUTHORIZE_GROUP_MEMBER } from "../../kernel/group-access.js"
import { IMAGE_STORE } from "../../kernel/image-store.js"
import { LIVE_UPDATES } from "../../kernel/live-updates.js"
import { READ_SNAPSHOT } from "../../kernel/read-snapshot.js"
import {
  AFTER_COMMIT,
  TRANSACTION_RUNNER,
} from "../../kernel/transaction-runner.js"
import { VENUE_VESTS } from "../../kernel/venue-vests.js"
import { CloseSession } from "../sessions/application/close-session.js"
import { CreateSession } from "../sessions/application/create-session.js"
import { PreviewClosing } from "../sessions/application/preview-closing.js"
import { StartMatch } from "../sessions/application/start-match.js"
import type { SessionConfig } from "../sessions/domain/session.js"
import { SessionsModule } from "../sessions/sessions.module.js"
import { CloseSeason } from "./application/close-season.js"
import { GetSeasonRanking } from "./application/get-season-ranking.js"
import { ListSeasons } from "./application/list-seasons.js"
import { SEASON_READER } from "./application/ports/season-reader.js"
import { SEASON_SNAPSHOT_STORE } from "./application/ports/season-snapshot-store.js"
import { SEASON_TURN } from "./application/ports/season-turn.js"
import { PreviewSeasonClosing } from "./application/preview-season-closing.js"
import { SeasonNumbersReader } from "./application/season-numbers.js"
import {
  SeasonAlreadyClosedError,
  SeasonWithoutSessionsError,
  SessionInProgressError,
} from "./domain/season-errors.js"
import { SeasonTransactionRunner } from "./infrastructure/season-transaction-runner.js"
import { SeasonsModule } from "./seasons.module.js"

/** A server where the tests may create databases of their own. None that exists is touched. */
const SERVER_URL = process.env["TEST_DATABASE_URL"]
const MIGRATIONS = path.resolve(import.meta.dirname, "../../../drizzle")

const { attendance, gameSession, match, matchEvent, matchPause, matchPlayer } =
  schema
const { player, season, seasonSnapshot, team, teamPlayer } = schema

const CONFIG: SessionConfig = {
  ...{ fieldPlayersPerTeam: 3, maxTeams: 4, sessionDurationMin: 60 },
  ...{ matchDurationMin: 10, changeoverEnabled: false, changeoverMin: 2 },
  goalkeeperMode: "none",
  rotationMode: "winner_stays",
  leftoverPolicy: "rotate_loser",
  ...{ assistsEnabled: true, drawMode: "random", eloKFactor: 32 },
}

interface TestDatabase {
  readonly pool: Pool
  readonly pooled: Database
  drop(): Promise<void>
}

async function createDatabase(): Promise<TestDatabase> {
  const name = `seasons_${randomUUID().replaceAll("-", "")}`
  await onServer(`create database ${name}`)
  const url = new URL(SERVER_URL ?? "")
  url.pathname = `/${name}`
  const pool = new Pool({ connectionString: url.href })
  return {
    pool,
    pooled: drizzle({ client: pool, schema, casing: DATABASE_CASING }),
    drop: async () => {
      await pool.end()
      await onServer(`drop database ${name}`)
    },
  }
}

async function onServer(statement: string): Promise<void> {
  const client = new Client({ connectionString: SERVER_URL })
  await client.connect()
  try {
    await client.query(statement)
  } finally {
    await client.end()
  }
}

function signal() {
  let resolve = () => {}
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

class Group {
  readonly ids = new Map<string, string>()
  readonly groupId: string = randomUUID()
  readonly seasonId: string = randomUUID()
  readonly venueId: string = randomUUID()
  private days = 0

  constructor(private readonly db: Database) {}

  get ref() {
    return { groupId: this.groupId, seasonId: this.seasonId }
  }

  id(name: string): string {
    const known = this.ids.get(name) ?? randomUUID()
    this.ids.set(name, known)
    return known
  }

  nameOf(id: string): string | undefined {
    return [...this.ids].find(([, known]) => known === id)?.[0]
  }

  /** `a` to `f` are regulars, and `g` is a guest. */
  async save(): Promise<this> {
    const { db, groupId } = this
    await db.insert(schema.group).values({
      ...{ id: groupId, name: "Racha", slug: groupId },
      ...{ plan: "free", showAds: false },
    })
    await db.insert(schema.groupSettings).values({
      ...{ groupId, ...CONFIG, initialElo: 1200, requiresApproval: false },
    })
    await db.insert(season).values({
      ...{ id: this.seasonId, groupId, name: "2026" },
      ...{ startsOn: "2026-01-10", status: "open" },
    })
    await db.insert(schema.venue).values({
      ...{ id: this.venueId, groupId, name: "Quadra", isDefault: true },
      vestSet: [],
    })
    await db.insert(player).values(
      [..."abcdefg"].map((name, index) => ({
        ...{ id: this.id(name), groupId, name, elo: 1200 + index },
        position: "outfield" as const,
        type: name === "g" ? ("guest" as const) : ("regular" as const),
        status: "active" as const,
        ...({
          skill: "medium",
          fieldPosition: "midfield",
          pace: "medium",
        } as const),
      }))
    )
    return this
  }

  async session(
    status: "preparing" | "drawn" | "in_progress" | "closed" | "canceled",
    { withTeams = status !== "preparing", seasonId = this.seasonId } = {}
  ): Promise<string> {
    const { db, groupId } = this
    const startsAt = new Date(Date.UTC(2026, 2, 1 + 2 * this.days++, 23))
    const [created] = await db
      .insert(gameSession)
      .values({
        ...{ groupId, seasonId, venueId: this.venueId, startsAt, status },
        ...{ plannedMatches: 4, ...CONFIG },
        canceledAt: status === "canceled" ? startsAt : null,
        closedAt: status === "closed" ? startsAt : null,
      })
      .returning({ id: gameSession.id })
    const sessionId = created?.id ?? ""
    if (withTeams) await this.teams(sessionId)
    return sessionId
  }

  teamsOf(sessionId: string) {
    return {
      teamAId: this.id(`${sessionId}/A`),
      teamBId: this.id(`${sessionId}/B`),
    }
  }

  /** `goals` has who scored, an own goal in upper case. The sides are `abc` and `def`. */
  async match(
    sessionId: string,
    goals: string,
    { number = 1, sideA = "abc", sideB = "def" } = {}
  ): Promise<string> {
    const { db, groupId } = this
    const { teamAId, teamBId } = this.teamsOf(sessionId)
    const ref = { groupId, sessionId, matchId: randomUUID() }
    await db.insert(match).values({
      ...{ id: ref.matchId, groupId, sessionId, number, teamAId, teamBId },
      status: "finished",
      startedAt: new Date("2026-03-01T23:00:00Z"),
      endedAt: new Date("2026-03-01T23:10:00Z"),
    })
    const stays = (side: string, teamId: string) =>
      [...side].map((name) => ({
        ...{
          ...ref,
          teamId,
          playerId: this.id(name),
          role: "outfield" as const,
        },
        ...{ enteredAtS: 0, leftAtS: 600 },
      }))
    await db
      .insert(matchPlayer)
      .values([...stays(sideA, teamAId), ...stays(sideB, teamBId)])
    for (const [index, scorer] of [...goals].entries()) {
      const name = scorer.toLowerCase()
      const isOwnGoal = name !== scorer
      await db.insert(matchEvent).values({
        ...{ ...ref, clientEventId: randomUUID(), minuteS: index },
        type: isOwnGoal ? "own_goal" : "goal",
        teamId: sideA.includes(name) ? teamAId : teamBId,
        playerId: this.id(name),
        payload: isOwnGoal ? {} : { isPenalty: false },
      })
    }
    return ref.matchId
  }

  private async teams(sessionId: string): Promise<void> {
    const { db, groupId } = this
    const { teamAId, teamBId } = this.teamsOf(sessionId)
    await db.insert(team).values([
      {
        ...{ id: teamAId, groupId, sessionId, name: "Azul", position: 1 },
        colorName: "Azul",
        colorHex: "#0000FF",
      },
      {
        ...{ id: teamBId, groupId, sessionId, name: "Verde", position: 2 },
        colorName: "Verde",
        colorHex: "#00FF00",
      },
    ])
    const joinedAt = new Date("2026-03-01T22:00:00Z")
    await db.insert(teamPlayer).values(
      [..."abcdef"].map((name) => ({
        ...{ groupId, sessionId, playerId: this.id(name), joinedAt },
        teamId: "abc".includes(name) ? teamAId : teamBId,
      }))
    )
    await db.insert(attendance).values([
      ...[..."abcdef"].map((name) => ({
        ...{ groupId, sessionId, playerId: this.id(name) },
        status: "confirmed" as const,
      })),
      {
        ...{ groupId, sessionId, playerId: this.id("g") },
        ...{ status: "queued" as const, queuePosition: 1 },
      },
    ])
  }

  seasonsInDatabase() {
    return this.db
      .select({
        id: season.id,
        name: season.name,
        status: season.status,
        endsOn: season.endsOn,
      })
      .from(season)
      .where(eq(season.groupId, this.groupId))
      .orderBy(asc(season.createdAt))
  }

  async sessionsInDatabase() {
    const rows = await this.db
      .select({
        id: gameSession.id,
        seasonId: gameSession.seasonId,
        status: gameSession.status,
      })
      .from(gameSession)
      .where(eq(gameSession.groupId, this.groupId))
    return new Map(rows.map(({ id, ...row }) => [id, row]))
  }

  snapshotsInDatabase() {
    return this.db
      .select()
      .from(seasonSnapshot)
      .where(eq(seasonSnapshot.groupId, this.groupId))
  }

  async openInClosedSeason(): Promise<number> {
    return this.db.$count(
      this.db
        .select({ id: gameSession.id })
        .from(gameSession)
        .innerJoin(season, eq(season.id, gameSession.seasonId))
        .where(
          and(
            eq(gameSession.groupId, this.groupId),
            eq(season.status, "closed"),
            sql`${gameSession.status} in ('preparing', 'drawn', 'in_progress')`
          )
        )
        .as("lost")
    )
  }

  /** All that the closing of a season could change. */
  async everything() {
    const { db, groupId } = this
    const of = async (
      table: typeof attendance | typeof teamPlayer | typeof team | typeof player
    ) =>
      db
        .select()
        .from(table)
        .where(eq(table.groupId, groupId))
        .orderBy(asc(table.id))
    return {
      seasons: await this.seasonsInDatabase(),
      sessions: await this.sessionsInDatabase(),
      snapshots: await this.snapshotsInDatabase(),
      players: await of(player),
      teams: await of(team),
      teamPlayers: await of(teamPlayer),
      attendance: await of(attendance),
    }
  }
}

async function openModule(
  transactions: DatabaseTransactions
): Promise<TestingModule> {
  const unused = { execute: () => Promise.reject(new Error("unused")) }
  const shared = [
    { provide: DATABASE, useValue: transactions.database },
    { provide: TRANSACTION_RUNNER, useValue: transactions },
    { provide: READ_SNAPSHOT, useValue: transactions },
    { provide: AFTER_COMMIT, useValue: transactions },
    { provide: LIVE_UPDATES, useValue: { publish: () => undefined } },
    { provide: IMAGE_STORE, useValue: { urlOf: (key: string) => key } },
    { provide: VENUE_VESTS, useValue: {} },
    { provide: AUTHENTICATE_REQUEST, useValue: unused },
    { provide: AUTHORIZE_GROUP_MEMBER, useValue: unused },
  ]

  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot(ADMIN_THROTTLERS),
      SharedModule,
      SessionsModule,
      SeasonsModule,
    ],
  }).compile()
  return moduleRef
}

describe.skipIf(!SERVER_URL)("seasons in Postgres", () => {
  let database: TestDatabase
  let transactions: DatabaseTransactions
  let db: Database
  let moduleRef: TestingModule

  beforeAll(async () => {
    database = await createDatabase()
    await migrate(database.pooled, { migrationsFolder: MIGRATIONS })
    transactions = new DatabaseTransactions(database.pooled)
    db = transactions.database
    moduleRef = await openModule(transactions)
  })

  afterAll(async () => {
    await moduleRef?.close()
    await database?.drop()
  })

  const newGroup = () => new Group(db).save()
  const use = <Service>(
    token: abstract new (...args: never[]) => Service
  ): Service => moduleRef.get(token, { strict: false })
  const close = (group: Group, nextName = "2027") =>
    use(CloseSeason).execute({ ...group.ref, nextName })

  /**
   * Does `first` and keeps its locks, starts `second` and only lets go once it waits for them.
   * Fails when `second` ends without waiting.
   */
  async function whileHolding<First, Second>(
    first: () => Promise<First>,
    second: () => Promise<Second>
  ): Promise<{ first: First; second: PromiseSettledResult<Second> }> {
    const held = signal()
    const release = signal()
    const holder = transactions.run(async () => {
      const result = await first()
      held.resolve()
      await release.promise
      return result
    })
    await Promise.race([held.promise, holder])
    let hasEnded = false
    const waiting = Promise.allSettled([second()]).then(([result]) => {
      hasEnded = true
      return result
    })
    try {
      while (!(await isSomeoneWaiting())) {
        if (hasEnded) throw new Error("It did not wait for the lock")
      }
    } finally {
      release.resolve()
    }
    return { first: await holder, second: await waiting }
  }

  async function isSomeoneWaiting(): Promise<boolean> {
    const { rows } = await database.pool.query(
      `select 1 from pg_stat_activity
       where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0`
    )
    return rows.length > 0
  }

  describe("migration 0026", () => {
    it("runs over the data of the previous version and keeps it", async () => {
      const older = await createDatabase()
      const folder = await mkdtemp(path.join(tmpdir(), "migrations-"))
      try {
        await cp(MIGRATIONS, folder, { recursive: true })
        const journalPath = path.join(folder, "meta/_journal.json")
        const journal = JSON.parse(await readFile(journalPath, "utf8")) as {
          entries: { tag: string }[]
        }
        const index = journal.entries.findIndex(
          ({ tag }) => tag === "0026_season_snapshot"
        )
        expect(index).toBe(26)
        journal.entries.length = index
        await writeFile(journalPath, JSON.stringify(journal))
        await migrate(older.pooled, { migrationsFolder: folder })
        const group = await new Group(older.pooled).save()
        await group.match(await group.session("closed"), "aab")
        await expect(group.snapshotsInDatabase()).rejects.toThrow()

        await migrate(older.pooled, { migrationsFolder: MIGRATIONS })

        expect(await group.seasonsInDatabase()).toMatchObject([
          { status: "open" },
        ])
        expect(await older.pooled.$count(matchEvent)).toBe(3)
        expect(await group.snapshotsInDatabase()).toEqual([])
      } finally {
        await rm(folder, { recursive: true })
        await older.drop()
      }
    })

    it("refuses a season of another group, a repeated player, a negative count and a champion out of the first place", async () => {
      const group = await newGroup()
      const other = await newGroup()
      const row = {
        ...{
          ...group.ref,
          playerId: group.id("a"),
          position: null as number | null,
          positionWithGuests: null as number | null,
        },
        ...{ isChampion: false, points: 0, gamesPlayed: 1, wins: 0, draws: 0 },
        ...{ losses: 1, goals: 0, assists: 0, elo: 1200 },
      }
      const refusalOf = (changes: Partial<typeof row>) =>
        db
          .insert(seasonSnapshot)
          .values({ ...row, ...changes })
          .then(
            () => null,
            (error: Error) =>
              (error.cause as { constraint?: string }).constraint
          )

      expect(await refusalOf({ seasonId: other.seasonId })).toBe(
        "season_snapshot_season_fk"
      )
      expect(await refusalOf({ playerId: other.id("a") })).toBe(
        "season_snapshot_player_fk"
      )
      expect(await refusalOf({ goals: -1 })).toBe("season_snapshot_counts_min")
      for (const position of [null, 2]) {
        expect(
          await refusalOf({ isChampion: true, position, positionWithGuests: 2 })
        ).toBe("season_snapshot_champion_first")
      }
      expect(await refusalOf({ position: 1 })).toBe(
        "season_snapshot_listed_with_guests"
      )
      expect(await refusalOf({ positionWithGuests: 0 })).toBe(
        "season_snapshot_position_with_guests_min"
      )
      expect(await refusalOf({})).toBeNull()
      expect(await refusalOf({})).toBe(
        "season_snapshot_season_id_player_id_unique"
      )
    })
  })

  describe("reading", () => {
    it("lists the seasons of the group with their closed sessions, the open one first", async () => {
      const group = await newGroup()
      const other = await newGroup()
      await other.session("closed")
      for (const status of [
        "closed",
        "closed",
        "canceled",
        "preparing",
      ] as const) {
        await group.session(status)
      }
      await close(group)
      const list = () => use(ListSeasons).execute(group.groupId)
      const [second] = await list()
      await group.session("closed", { seasonId: second?.id })
      await use(CloseSeason).execute({
        ...{
          groupId: group.groupId,
          seasonId: second?.id ?? "",
          nextName: "2028",
        },
      })

      expect(
        (await list()).map(({ name, status, closedSessions }) => [
          name,
          status,
          closedSessions,
        ])
      ).toEqual([
        ["2028", "open", 0],
        ["2027", "closed", 1],
        ["2026", "closed", 2],
      ])
    })

    it("counts only the closed sessions, of the season and the group, and no voided goal", async () => {
      const group = await newGroup()
      const other = await newGroup()
      await other.match(await other.session("closed"), "ddd")
      const closed = await group.session("closed")
      const matchId = await group.match(closed, "aaD")
      await group.match(closed, "", { number: 2, sideB: "deg" })
      await group.match(await group.session("canceled"), "ddd")
      await group.match(await group.session("in_progress"), "ddd")
      await db.insert(matchEvent).values({
        ...{
          groupId: group.groupId,
          sessionId: closed,
          matchId,
          clientEventId: randomUUID(),
        },
        ...{ type: "goal", minuteS: 9, teamId: group.teamsOf(closed).teamBId },
        ...{
          playerId: group.id("f"),
          payload: { isPenalty: false },
          voidedAt: new Date(),
        },
      })
      await db.insert(matchPause).values({
        ...{ groupId: group.groupId, matchId, clientEventId: randomUUID() },
        pausedAt: new Date("2026-03-01T23:01:00Z"),
        resumedAt: new Date("2026-03-01T23:02:00Z"),
        resumeReceivedAt: new Date("2026-03-01T23:02:00Z"),
      })

      const { matches } = await use(SeasonNumbersReader).read(group.ref)
      const ranking = (includeGuests: boolean) =>
        use(GetSeasonRanking).execute({ ...group.ref, includeGuests })
      const placesOf = async (includeGuests: boolean) =>
        (await ranking(includeGuests)).standings.map(
          ({ playerId, position, points, matches, goals }) =>
            [group.nameOf(playerId), position, points, matches, goals] as const
        )

      expect(
        matches
          .map(({ goalsA, goalsB, playedS }) => [goalsA, goalsB, playedS])
          .sort()
      ).toEqual([
        [0, 0, 600],
        [3, 0, 540],
      ])
      const byName = (rows: Awaited<ReturnType<typeof placesOf>>) =>
        rows.toSorted(
          (one, two) =>
            one[1] - two[1] || String(one[0]).localeCompare(String(two[0]))
        )
      expect(byName(await placesOf(false))).toEqual([
        ["a", 1, 4, 2, 2],
        ["b", 2, 4, 2, 0],
        ["c", 2, 4, 2, 0],
        ["d", 4, 1, 2, 0],
        ["e", 4, 1, 2, 0],
        ["f", 6, 0, 1, 0],
      ])
      expect(byName(await placesOf(true))).toContainEqual(["g", 4, 1, 1, 0])
    })

    it("previews the closing, and writes nothing", async () => {
      const group = await newGroup()
      await group.match(await group.session("closed"), "aaD")
      await group.session("preparing")
      await group.session("drawn")
      const before = await group.everything()

      const preview = await use(PreviewSeasonClosing).execute(group.ref)

      expect(preview).toMatchObject({
        champions: [{ playerId: group.id("a") }],
        topScorers: [{ player: { id: group.id("a") }, goals: 2 }],
        ...{
          sessions: 1,
          matches: 1,
          goals: 3,
          movingSessions: 2,
          blockedBy: null,
        },
      })
      expect(await group.everything()).toEqual(before)
    })
  })

  describe("closing", () => {
    /** With one closed night, one of each session to come and one that was canceled. */
    async function groupToClose() {
      const group = await newGroup()
      const closed = await group.session("closed")
      await group.match(closed, "aab")
      await group.match(closed, "ag", { number: 2, sideB: "deg" })
      const preparing = await group.session("preparing")
      const drawn = await group.session("drawn")
      const canceled = await group.session("canceled")
      return { group, closed, preparing, drawn, canceled }
    }

    it("keeps the numbers, opens the next and takes along the sessions to come, with answers and teams", async () => {
      const { group, closed, preparing, drawn, canceled } = await groupToClose()
      const before = await group.everything()

      const next = await close(group, "Verão")

      const after = await group.everything()
      expect(after.seasons).toMatchObject([
        {
          id: group.seasonId,
          name: "2026",
          status: "closed",
          endsOn: next.startsOn,
        },
        { id: next.id, name: "Verão", status: "open", endsOn: null },
      ])
      expect(after.sessions.get(preparing)).toEqual({
        seasonId: next.id,
        status: "preparing",
      })
      expect(after.sessions.get(drawn)).toEqual({
        seasonId: next.id,
        status: "drawn",
      })
      expect(after.sessions.get(closed)?.seasonId).toBe(group.seasonId)
      expect(after.sessions.get(canceled)?.seasonId).toBe(group.seasonId)
      const { players, teams, teamPlayers, attendance } = before
      expect(after).toMatchObject({ players, teams, teamPlayers, attendance })
      const snapshotOf = (name: string) =>
        after.snapshots.find(({ playerId }) => playerId === group.id(name))
      expect(after.snapshots).toHaveLength(7)
      expect(snapshotOf("a")).toMatchObject({
        ...{
          position: 1,
          isChampion: true,
          points: 4,
          gamesPlayed: 2,
          elo: 1200,
        },
        ...{ wins: 1, draws: 1, losses: 0, goals: 3, assists: 0 },
      })
      expect(snapshotOf("g")).toMatchObject({
        position: null,
        isChampion: false,
        goals: 1,
      })
    })

    it("gives the title to an injured regular, and keeps the numbers of an inactive one without a place", async () => {
      const { group } = await groupToClose()
      const setStatus = (name: string, status: "injured" | "inactive") =>
        db
          .update(player)
          .set({ status })
          .where(eq(player.id, group.id(name)))
      await setStatus("a", "inactive")
      await setStatus("b", "injured")

      await close(group)
      await setStatus("b", "inactive")

      const kept = await group.snapshotsInDatabase()
      const snapshotOf = (name: string) =>
        kept.find(({ playerId }) => playerId === group.id(name))
      expect(snapshotOf("a")).toMatchObject({
        ...{ position: null, isChampion: false, goals: 3 },
      })
      expect(snapshotOf("b")).toMatchObject({ position: 1, isChampion: true })
      const { standings, championIds } = await use(GetSeasonRanking).execute({
        ...{ ...group.ref, includeGuests: false },
      })
      expect(championIds).toEqual([group.id("b")])
      expect(standings[0]?.playerId).toBe(group.id("b"))
      expect(standings.map(({ playerId }) => playerId)).not.toContain(
        group.id("a")
      )
    })

    it("keeps both lists as they were when the players change type and situation", async () => {
      const { group } = await groupToClose()
      const change = (
        name: string,
        changes: Partial<Pick<typeof player.$inferInsert, "type" | "status">>
      ) =>
        db
          .update(player)
          .set(changes)
          .where(eq(player.id, group.id(name)))
      const list = async (includeGuests: boolean) => {
        const { standings, championIds } = await use(GetSeasonRanking).execute({
          ...group.ref,
          includeGuests,
        })
        return {
          places: standings.map(
            ({ playerId, position }) =>
              [group.nameOf(playerId), position] as const
          ),
          championIds,
        }
      }
      const lists = async () => [await list(false), await list(true)]
      await change("f", { status: "inactive" })
      await close(group)
      const before = await lists()
      const namesIn = (index: number) =>
        before[index]?.places.map(([name]) => name).sort()
      expect(namesIn(0)).toEqual(["a", "b", "c", "d", "e"])
      expect(namesIn(1)).toEqual(["a", "b", "c", "d", "e", "g"])

      await change("g", { type: "regular" })
      await change("a", { type: "guest" })
      await change("f", { type: "guest", status: "active" })
      expect(await lists()).toEqual(before)

      await change("g", { type: "guest", status: "inactive" })
      expect(await lists()).toEqual(before)
      await change("g", { status: "active" })
      expect(await lists()).toEqual(before)
    })

    it("reads the closed season from what was saved", async () => {
      const { group, closed } = await groupToClose()
      const ranking = () =>
        use(GetSeasonRanking).execute({ ...group.ref, includeGuests: true })
      const open = await ranking()
      await close(group)
      await db.delete(matchEvent).where(eq(matchEvent.sessionId, closed))

      const saved = await ranking()

      expect(saved.championIds).toEqual([group.id("a")])
      expect(saved.standings).toMatchObject(open.standings)
      await expect(
        use(PreviewSeasonClosing).execute(group.ref)
      ).rejects.toThrow(SeasonAlreadyClosedError)
    })

    it("answers the season that followed each one, even when all of them close on the same day", async () => {
      const { group } = await groupToClose()
      const second = await close(group, "B")
      await group.session("closed", { seasonId: second.id })
      const secondRef = { groupId: group.groupId, seasonId: second.id }
      const third = await use(CloseSeason).execute({
        ...secondRef,
        nextName: "C",
      })
      const before = await group.everything()

      expect(await close(group, "Outro")).toMatchObject({
        id: second.id,
        closedSessions: 1,
      })
      expect(
        await use(CloseSeason).execute({ ...secondRef, nextName: "Outro" })
      ).toEqual(third)
      expect(await group.everything()).toEqual(before)
    })

    it("is refused without a closed session or with one in progress, and writes nothing", async () => {
      const group = await newGroup()
      await group.session("drawn")
      const empty = await group.everything()
      await expect(close(group)).rejects.toThrow(SeasonWithoutSessionsError)
      expect(await group.everything()).toEqual(empty)

      await group.session("closed")
      await group.session("in_progress")
      const running = await group.everything()
      await expect(close(group)).rejects.toThrow(SessionInProgressError)
      expect(await group.everything()).toEqual(running)
    })

    it.each([
      ["saveSnapshots", SEASON_SNAPSHOT_STORE],
      ["closeSeason", SEASON_TURN],
      ["openSeason", SEASON_TURN],
      ["moveSessions", SEASON_TURN],
    ] as const)(
      "leaves nothing behind when it fails after %s",
      async (step, port) => {
        const { group } = await groupToClose()
        const before = await group.everything()
        const portOf = (token: symbol) => {
          const real = moduleRef.get<object>(token, { strict: false })
          if (token !== port) return real
          return new Proxy(real, {
            get: (target, name) => {
              const member = Reflect.get(target, name) as (
                ...args: unknown[]
              ) => Promise<unknown>
              return async (...args: unknown[]) => {
                const result = await member.apply(target, args)
                if (name === step) throw new Error("boom")
                return result
              }
            },
          })
        }
        const closing = new CloseSeason(
          use(SeasonTransactionRunner),
          portOf(SEASON_TURN) as never,
          moduleRef.get(SEASON_READER, { strict: false }),
          use(SeasonNumbersReader),
          portOf(SEASON_SNAPSHOT_STORE) as never,
          () => new Date()
        )

        await expect(
          closing.execute({ ...group.ref, nextName: "2027" })
        ).rejects.toThrow("boom")
        expect(await group.everything()).toEqual(before)
      }
    )

    describe("at the same time as", () => {
      const startMatch = (group: Group, sessionId: string) => () =>
        use(StartMatch).execute({
          ...{ groupId: group.groupId, sessionId, ...group.teamsOf(sessionId) },
        })
      const createSession = (group: Group) => () =>
        use(CreateSession).execute({
          ...{ groupId: group.groupId, venueId: group.venueId },
          startsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          confirmSameDay: false,
        })

      it("another closing: both answer the same next season, opened once", async () => {
        const { group } = await groupToClose()

        const { first, second } = await whileHolding(
          () => close(group, "Primeiro"),
          () => close(group, "Segundo")
        )

        expect(second).toEqual({ status: "fulfilled", value: first })
        expect(await group.seasonsInDatabase()).toHaveLength(2)
        expect(await group.snapshotsInDatabase()).toHaveLength(7)
      })

      it("a session being scheduled first: it goes to the next season", async () => {
        const { group } = await groupToClose()

        const { first, second } = await whileHolding(createSession(group), () =>
          close(group)
        )

        const next = second.status === "fulfilled" ? second.value : null
        expect((await group.sessionsInDatabase()).get(first.id)?.seasonId).toBe(
          next?.id
        )
        expect(await group.openInClosedSeason()).toBe(0)
      })

      it("a session being scheduled after: it is born in the next season", async () => {
        const { group } = await groupToClose()

        const { first, second } = await whileHolding(
          () => close(group),
          createSession(group)
        )

        const created = second.status === "fulfilled" ? second.value.id : ""
        expect((await group.sessionsInDatabase()).get(created)?.seasonId).toBe(
          first.id
        )
        expect(await group.openInClosedSeason()).toBe(0)
      })

      it("a first match starting before: the closing is refused and writes nothing", async () => {
        const { group, drawn } = await groupToClose()

        const { second } = await whileHolding(startMatch(group, drawn), () =>
          close(group)
        )

        expect(second).toMatchObject({ reason: new SessionInProgressError() })
        expect((await group.sessionsInDatabase()).get(drawn)).toEqual({
          seasonId: group.seasonId,
          status: "in_progress",
        })
        expect(await group.seasonsInDatabase()).toHaveLength(1)
        expect(await group.snapshotsInDatabase()).toEqual([])
      })

      it("a first match starting after: it starts in the next season", async () => {
        const { group, drawn } = await groupToClose()

        const { first, second } = await whileHolding(
          () => close(group),
          startMatch(group, drawn)
        )

        expect(second.status).toBe("fulfilled")
        expect((await group.sessionsInDatabase()).get(drawn)).toEqual({
          seasonId: first.id,
          status: "in_progress",
        })
        expect(await group.openInClosedSeason()).toBe(0)
      })

      it("a session being closed: its matches and its ELO are in what is kept", async () => {
        const { group } = await groupToClose()
        const sessionId = await group.session("in_progress")
        await group.match(sessionId, "ddd")
        const night = {
          groupId: group.groupId,
          sessionId,
          role: "owner" as const,
        }
        const { standings } = await use(PreviewClosing).execute(night)

        const { second } = await whileHolding(
          () =>
            use(CloseSession).execute({
              ...night,
              standings,
            }),
          () => close(group)
        )

        expect(second.status).toBe("fulfilled")
        const [kept] = await db
          .select({
            goals: seasonSnapshot.goals,
            matches: seasonSnapshot.gamesPlayed,
            elo: seasonSnapshot.elo,
            current: player.elo,
          })
          .from(seasonSnapshot)
          .innerJoin(player, eq(player.id, seasonSnapshot.playerId))
          .where(eq(seasonSnapshot.playerId, group.id("d")))
        expect(kept).toMatchObject({ goals: 3, matches: 3 })
        expect(kept?.elo).toBeGreaterThan(1203)
        expect(kept?.elo).toBe(kept?.current)
      })
    })
  })
})
