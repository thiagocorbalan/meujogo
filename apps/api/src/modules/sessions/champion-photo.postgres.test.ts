import type { TestingModule } from "@nestjs/testing"
import { eq, sql } from "drizzle-orm"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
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
} from "./application/ports/champion-photo-store.js"
import { SweepChampionPhotos } from "./application/sweep-champion-photos.js"

const PHOTO = new Uint8Array([1])

describe.skipIf(!SERVER_URL)("the photo of the champion in Postgres", () => {
  const files = new Set<string>()
  const images = {
    save: async () => {
      const key = `photo-${String(++saved)}`
      files.add(key)
      return key
    },
    delete: async (key: string) => files.delete(key),
    listSavedBefore: async () => [...files],
  }
  let saved = 0
  let database: TestDatabase
  let transactions: DatabaseTransactions
  let db: Database
  let moduleRef: TestingModule
  let group: Group
  let ref: { groupId: string; sessionId: string }

  beforeAll(async () => {
    database = await createDatabase()
    await migrate(database.pooled, { migrationsFolder: MIGRATIONS })
    transactions = new DatabaseTransactions(database.pooled)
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

    expect([...files]).toEqual([await savedKey()])
  })

  it("leaves no lost file when a change and a delete meet", async () => {
    await change()

    await Promise.all([change(), remove()])

    const key = await savedKey()
    expect([...files]).toEqual(key ? [key] : [])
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
    expect([...files]).toEqual([key])
  })

  it("sweeps what no session has, and keeps the photos of every group", async () => {
    await change()
    const other = await new Group(db).save()
    const otherSession = await other.session("closed")
    await change({ groupId: other.groupId, sessionId: otherSession })
    const used = [...files]
    files.add("lost")
    const keys = moduleRef.get(CHAMPION_PHOTO_KEYS)

    const deleted = await new SweepChampionPhotos(
      ...([images, keys, () => new Date()] as const)
    ).execute()

    expect(deleted).toBe(1)
    expect([...files]).toEqual(used)
  })

  it("keeps the new file when the connection falls after the commit", async () => {
    await change()
    // The commit happens, and then its answer is lost.
    const run = transactions.run.bind(transactions)
    vi.spyOn(transactions, "run").mockImplementationOnce(async (work) => {
      await run(work)
      throw new Error("Connection terminated unexpectedly")
    })

    await expect(change()).rejects.toThrow("Connection terminated")

    expect(files).toContain(await savedKey())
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
