import { expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleChampionPhotos } from "./drizzle-champion-photos.js"

const ref = { groupId: "group_1", sessionId: "session_1" }
const OF_THE_SESSION = `where ("game_session"."group_id" = $%1 and "game_session"."id" = $%2)`
const scopeFrom = (first: number) =>
  OF_THE_SESSION.replace("%1", String(first)).replace("%2", String(first + 1))

it.each([
  [[["a.webp"]], "a.webp"],
  [[[null]], null],
  [[], null],
])("finds the key in %j, only in the group", async (rows, key) => {
  const { db, queries } = databaseAnswering(() => rows)

  await expect(new DrizzleChampionPhotos(db).findPhotoKey(ref)).resolves.toBe(
    key
  )

  expect(queries[0]?.params).toEqual(["group_1", "session_1"])
  expect(queries[0]?.text).toContain(scopeFrom(1))
})

it.each(["a.webp", null])("saves %j, only in the group", async (key) => {
  const { db, queries } = databaseAnswering(() => [])

  await new DrizzleChampionPhotos(db).savePhotoKey(ref, key)

  expect(queries).toHaveLength(1)
  expect(queries[0]?.params).toEqual([
    ...[key, expect.anything(), "group_1", "session_1"],
  ])
  expect(queries[0]?.text).toContain(scopeFrom(3))
})

it("lists the keys in use of every group, the closed ones too (RN-238)", async () => {
  const { db, queries } = databaseAnswering(() => [["a.webp"], ["b.webp"]])

  await expect(new DrizzleChampionPhotos(db).listKeysInUse()).resolves.toEqual([
    ...["a.webp", "b.webp"],
  ])

  expect(queries[0]?.text).toBe(
    `select "champion_photo_key" from "game_session" where "game_session"."champion_photo_key" is not null`
  )
})

it.each([
  [[["a.webp"]], "a.webp"],
  [[[null]], null],
  [[], undefined],
])(
  "tells a session without a photo from one it does not know: %j",
  async (rows, key) => {
    const { db } = databaseAnswering(() => rows)

    await expect(
      new DrizzleChampionPhotos(db).findKeyOf("session_1")
    ).resolves.toBe(key)
  }
)
