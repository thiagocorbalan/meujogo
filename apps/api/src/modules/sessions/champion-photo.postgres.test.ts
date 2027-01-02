import type { TestingModule } from "@nestjs/testing"
import { eq, sql } from "drizzle-orm"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { DatabaseTransactions } from "../../db/database-transactions.js"
import type { Database } from "../../db/database.js"
import { gameSession, sessionStanding } from "../../db/schema/index.js"
import { NotFoundError } from "../../kernel/domain-error.js"
import {
  Group,
  MIGRATIONS,
  SERVER_URL,
  createDatabase,
  migrateBefore,
  openModule,
  withPhotoColumn,
  type TestDatabase,
} from "../../testing/postgres-group.js"
import { GetHallOfFame } from "../seasons/application/get-hall-of-fame.js"
import { ChangeChampionPhoto } from "./application/change-champion-photo.js"
import { DeleteChampionPhoto } from "./application/delete-champion-photo.js"
import {
  CHAMPION_PHOTO_KEYS,
  CHAMPION_PHOTO_READER,
  type ChampionPhotoKeys,
} from "./application/ports/champion-photo-store.js"
import { SweepChampionPhotos } from "./application/sweep-champion-photos.js"
import { DrizzleChampionPhotos } from "./infrastructure/drizzle-champion-photos.js"

const PHOTO = new Uint8Array([1])

describe.skipIf(!SERVER_URL)("the photo of the champion in Postgres", () => {
  /** The session of each file. */
  const files = new Map<string, string>()
  const images = {
    save: async (ownerId: string) => {
      const key = `photo-${String(++saved)}`
      files.set(key, ownerId)
      return key
    },
    delete: async (key: string) => files.delete(key),
    listSavedBefore: async () =>
      [...files].map(([key, ownerId]) => ({ key, ownerId })),
  }
  let saved = 0
  let database: TestDatabase
  let db: Database
  let moduleRef: TestingModule
  let group: Group
  let ref: { groupId: string; sessionId: string }

  beforeAll(async () => {
    database = await createDatabase()
    await migrate(database.pooled, { migrationsFolder: MIGRATIONS })
    const transactions = new DatabaseTransactions(database.pooled)
    db = transactions.database
    moduleRef = await openModule(transactions, images)
  })

  beforeEach(async () => {
    files.clear()
    group = await new Group(db).save()
    ref = { groupId: group.groupId, sessionId: await group.session("closed") }
  })

  afterAll(async () => {
    await moduleRef?.close()
    await database?.drop()
  })

  const change = (session = ref) =>
    moduleRef.get(ChangeChampionPhoto).execute({ ...session, content: PHOTO })
  const remove = () => moduleRef.get(DeleteChampionPhoto).execute(ref)
  const savedKey = async () => {
    const [session] = await db
      .select({ key: gameSession.championPhotoKey })
      .from(gameSession)
      .where(eq(gameSession.id, ref.sessionId))
    return session?.key ?? null
  }

  it("leaves only the file of the session after changes at the same time", async () => {
    await change()

    await Promise.all([change(), change(), change()])

    expect([...files.keys()]).toEqual([await savedKey()])
  })

  it("leaves no lost file when a change and a delete meet", async () => {
    await change()

    await Promise.all([change(), remove()])

    const key = await savedKey()
    expect([...files.keys()]).toEqual(key ? [key] : [])
  })

  it("keeps the old photo when the database refuses the new one", async () => {
    const key = await change()
    await db.execute(
      sql`alter table game_session add constraint frozen check (champion_photo_key = ${sql.raw(`'${key}'`)}) not valid`
    )

    try {
      await expect(change()).rejects.toThrow()
    } finally {
      await db.execute(sql`alter table game_session drop constraint frozen`)
    }

    expect(await savedKey()).toBe(key)
    expect([...files.keys()]).toEqual([key])
  })

  it("sweeps the same folder from two databases, each one only what it knows", async () => {
    await change()
    const other = await createDatabase()
    try {
      await migrate(other.pooled, { migrationsFolder: MIGRATIONS })
      const otherGroup = await new Group(other.pooled).save()
      const otherSession = await otherGroup.session("closed")
      const kept = [...files]
      files.set("lost here", ref.sessionId)
      files.set("lost there", otherSession)
      const sweep = (keys: ChampionPhotoKeys) =>
        new SweepChampionPhotos(images, keys, () => new Date()).execute()

      await expect(sweep(moduleRef.get(CHAMPION_PHOTO_KEYS))).resolves.toEqual({
        ...{ deleted: 1, unknown: 1 },
      })
      expect([...files.keys()]).toContain("lost there")
      await expect(
        sweep(new DrizzleChampionPhotos(other.pooled))
      ).resolves.toEqual({ deleted: 1, unknown: 1 })
      expect([...files]).toEqual(kept)
    } finally {
      await other.drop()
    }
  })

  it("does not reach the session of another group", async () => {
    await change()
    const key = await savedKey()
    const other = await new Group(db).save()
    const elsewhere = { ...ref, groupId: other.groupId }

    await expect(change(elsewhere)).rejects.toThrow(NotFoundError)
    await expect(
      moduleRef.get(CHAMPION_PHOTO_READER).findPhotoKey(elsewhere)
    ).resolves.toBeNull()
    expect(await savedKey()).toBe(key)
  })

  it.each(["in_progress", "canceled"] as const)(
    "refuses a key in a session that is %s",
    async (status) => {
      const sessionId = await group.session(status)

      await expect(
        db
          .update(gameSession)
          .set({ championPhotoKey: "lost" })
          .where(eq(gameSession.id, sessionId))
      ).rejects.toMatchObject({
        cause: { constraint: "game_session_champion_photo_closed" },
      })
    }
  )

  it("shows in the hall only the closed sessions of the group, with all their champions", async () => {
    await group.match(ref.sessionId, "")
    const { teamAId, teamBId } = group.teamsOf(ref.sessionId)
    await champions(group, ref.sessionId, [teamAId, teamBId])
    await change()
    for (const status of ["canceled", "in_progress"] as const) {
      const sessionId = await group.session(status)
      await champions(group, sessionId, [group.teamsOf(sessionId).teamAId])
    }
    const other = await new Group(db).save()
    await other.session("closed")
    const hall = moduleRef.get(GetHallOfFame, { strict: false })

    const { sessions, seasonChampions } = await hall.execute(group.ref)

    expect(seasonChampions).toBeNull()
    expect(
      sessions.map(({ id, championPhotoKey, champions: teams }) => ({
        ...{ id, championPhotoKey },
        teams: teams.map(({ team, players }) => [
          team.id,
          players.map((player) => group.nameOf(player.id)).join(""),
        ]),
      }))
    ).toEqual([
      {
        id: ref.sessionId,
        championPhotoKey: await savedKey(),
        teams: [
          [teamAId, "abc"],
          [teamBId, "def"],
        ],
      },
    ])
    await expect(
      hall.execute({ groupId: other.groupId, seasonId: group.seasonId })
    ).rejects.toThrow(NotFoundError)
  })

  async function champions(
    { groupId }: Group,
    sessionId: string,
    teamIds: readonly string[]
  ) {
    await db.insert(sessionStanding).values(
      teamIds.map((teamId) => ({
        ...{ groupId, sessionId, teamId, position: 1, isChampion: true },
        ...{ points: 1, wins: 0, draws: 1, losses: 0 },
        ...{ goalsFor: 0, goalsAgainst: 0 },
      }))
    )
  }
})

describe.skipIf(!SERVER_URL)("migration 0027", () => {
  it("runs over the data of the previous version and keeps it, without photos", async () => {
    const older = await createDatabase()
    try {
      await migrateBefore("0027_champion_photo", older.pooled)
      const statuses = ["closed", "in_progress", "canceled"] as const
      await withPhotoColumn(older.pooled, async () => {
        const group = await new Group(older.pooled).save()
        for (const status of statuses) await group.session(status)
      })

      await migrate(older.pooled, { migrationsFolder: MIGRATIONS })

      const rows = await older.pooled
        .select({
          status: gameSession.status,
          key: gameSession.championPhotoKey,
        })
        .from(gameSession)
        .orderBy(gameSession.startsAt)
      expect(rows).toEqual(statuses.map((status) => ({ status, key: null })))
    } finally {
      await older.drop()
    }
  })
})
