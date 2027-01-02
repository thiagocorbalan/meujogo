import { Global, Module } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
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
import { DatabaseTransactions } from "../db/database-transactions.js"
import { DATABASE, DATABASE_CASING, type Database } from "../db/database.js"
import * as schema from "../db/schema/index.js"
import { ADMIN_THROTTLERS } from "../http/admin-throttler.guard.js"
import { AUTHENTICATE_REQUEST } from "../kernel/authenticate-request.js"
import { AUTHORIZE_GROUP_MEMBER } from "../kernel/group-access.js"
import { IMAGE_STORE } from "../kernel/image-store.js"
import { LIVE_UPDATES } from "../kernel/live-updates.js"
import {
  PRIVATE_IMAGE_STORE,
  type PrivateImageStore,
} from "../kernel/private-image-store.js"
import { READ_SNAPSHOT } from "../kernel/read-snapshot.js"
import {
  AFTER_COMMIT,
  TRANSACTION_RUNNER,
} from "../kernel/transaction-runner.js"
import { VENUE_VESTS } from "../kernel/venue-vests.js"
import type { SessionConfig } from "../modules/sessions/domain/session.js"
import { SessionsModule } from "../modules/sessions/sessions.module.js"
import { SeasonsModule } from "../modules/seasons/seasons.module.js"

/** A server where the tests may create databases of their own. None that exists is touched. */
export const SERVER_URL = process.env["TEST_DATABASE_URL"]
export const MIGRATIONS = path.resolve(import.meta.dirname, "../../drizzle")

const { attendance, gameSession, match, matchEvent, matchPlayer } = schema
const { player, season, seasonSnapshot, team, teamPlayer } = schema

const CONFIG: SessionConfig = {
  ...{ fieldPlayersPerTeam: 3, maxTeams: 4, sessionDurationMin: 60 },
  ...{ matchDurationMin: 10, changeoverEnabled: false, changeoverMin: 2 },
  goalkeeperMode: "none",
  rotationMode: "winner_stays",
  leftoverPolicy: "rotate_loser",
  ...{ assistsEnabled: true, drawMode: "random", eloKFactor: 32 },
}

export interface TestDatabase {
  readonly pool: Pool
  readonly pooled: Database
  drop(): Promise<void>
}

export async function createDatabase(): Promise<TestDatabase> {
  const name = `test_${randomUUID().replaceAll("-", "")}`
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

export function signal() {
  let resolve = () => {}
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

export class Group {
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

export async function openModule(
  transactions: DatabaseTransactions,
  images: Partial<PrivateImageStore> = {}
): Promise<TestingModule> {
  const unused = { execute: () => Promise.reject(new Error("unused")) }
  const shared = [
    { provide: DATABASE, useValue: transactions.database },
    { provide: TRANSACTION_RUNNER, useValue: transactions },
    { provide: READ_SNAPSHOT, useValue: transactions },
    { provide: AFTER_COMMIT, useValue: transactions },
    { provide: LIVE_UPDATES, useValue: { publish: () => undefined } },
    { provide: IMAGE_STORE, useValue: { urlOf: (key: string) => key } },
    {
      provide: PRIVATE_IMAGE_STORE,
      useValue: { listSavedBefore: async () => [], ...images },
    },
    {
      provide: ConfigService,
      useValue: new ConfigService({ BETTER_AUTH_URL: "https://api.test" }),
    },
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

/** Applies only the migrations that came before `tag`. */
export async function migrateBefore(tag: string, db: Database): Promise<void> {
  const folder = await mkdtemp(path.join(tmpdir(), "migrations-"))
  try {
    await cp(MIGRATIONS, folder, { recursive: true })
    const journalPath = path.join(folder, "meta/_journal.json")
    const journal = JSON.parse(await readFile(journalPath, "utf8")) as {
      entries: { tag: string }[]
    }
    const index = journal.entries.findIndex((entry) => entry.tag === tag)
    if (index === -1) throw new Error(`No migration ${tag}`)
    journal.entries.length = index
    await writeFile(journalPath, JSON.stringify(journal))
    await migrate(db, { migrationsFolder: folder })
  } finally {
    await rm(folder, { recursive: true })
  }
}

/** Drizzle inserts every column of today, and a previous version does not have this one. */
export async function withPhotoColumn<Result>(
  db: Database,
  work: () => Promise<Result>
): Promise<Result> {
  await db.execute(sql`alter table game_session add champion_photo_key text`)
  const result = await work()
  await db.execute(sql`alter table game_session drop champion_photo_key`)
  return result
}
