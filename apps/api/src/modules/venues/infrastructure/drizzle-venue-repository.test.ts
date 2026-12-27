import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import type { GroupVenues } from "../application/ports/venue-repository.js"
import {
  VenueHasSessionsError,
  VenuesBusyError,
} from "../domain/venue-errors.js"
import { DrizzleVenueRepository } from "./drizzle-venue-repository.js"

const VEST_SET = [{ name: "Amarelo", hex: "#F2C200", isDefault: true }]

const ROW = [
  "venue_1",
  "Arena",
  "Rua A",
  "https://example.com",
  VEST_SET,
  false,
  "2026-12-26 18:00:00+00",
]

const arena = {
  id: "venue_1",
  name: "Arena",
  address: "Rua A",
  mapsUrl: "https://example.com",
  vestSet: VEST_SET,
  isDefault: false,
  archivedAt: new Date("2026-12-26T18:00:00Z"),
}

const IN_GROUP = `where ("venue"."group_id" = $1 and "venue"."id" = $2)`

function repositoryAnswering(answer: (text: string) => unknown[][]) {
  const queries: { text: string; params: unknown[] }[] = []
  const query = async (
    input: string | { text: string },
    params: unknown[] = []
  ) => {
    const text = typeof input === "string" ? input : input.text
    queries.push({ text, params })
    return { rows: answer(text) }
  }
  const db = drizzle({
    client: { query } as unknown as Pool,
    schema,
    casing: DATABASE_CASING,
  })
  return { venues: new DrizzleVenueRepository(db), queries }
}

async function changing<Result>(
  work: (venues: GroupVenues) => Promise<Result>,
  answer: (text: string) => unknown[][] = () => [ROW]
) {
  const { venues, queries } = repositoryAnswering((text) =>
    text.includes("group_settings") ? [[4]] : answer(text)
  )
  const outcome = await venues.change("group_1", work).then(
    (result) => ({ result, error: undefined }),
    (error: unknown) => ({ result: undefined, error })
  )
  const [begin, timeout, lock, ...rest] = queries
  return { ...outcome, begin, timeout, lock, end: rest.pop(), queries: rest }
}

describe("DrizzleVenueRepository.list (RN-002)", () => {
  it("lists the venues of the group", async () => {
    const { venues, queries } = repositoryAnswering(() => [ROW])

    await expect(venues.list("group_1")).resolves.toEqual([arena])
    expect(queries[0]?.text).toContain(
      `where "venue"."group_id" = $1 order by "venue"."name" asc, "venue"."id" asc`
    )
    expect(queries[0]?.params).toEqual(["group_1"])
  })
})

describe("DrizzleVenueRepository.change", () => {
  it("locks the settings of the group before anything else", async () => {
    const { result, begin, timeout, lock, end } = await changing(
      async ({ maxTeams }) => maxTeams
    )

    expect(result).toBe(4)
    expect(begin?.text).toBe("begin")
    expect(timeout?.text).toBe("set local lock_timeout = '1s'")
    expect(lock?.text).toMatch(
      /from "group_settings" where "group_settings"."group_id" = \$1 for update$/
    )
    expect(lock?.params).toEqual(["group_1"])
    expect(end?.text).toBe("commit")
  })

  it("undoes everything when the work fails", async () => {
    const failure = new Error("refused")
    const { error, end } = await changing(() => Promise.reject(failure))

    expect(error).toBe(failure)
    expect(end?.text).toBe("rollback")
  })

  it.each([
    ["55P03", true],
    ["57014", false],
  ])("takes the failure %s for a busy group: %s", async (code, isBusy) => {
    const { venues, queries } = repositoryAnswering((text) => {
      if (!text.endsWith("for update")) return []
      throw Object.assign(new Error("refused"), { code })
    })

    const error = await venues
      .change("group_1", async () => null)
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(Error)
    expect(error instanceof VenuesBusyError).toBe(isBusy)
    expect(queries.at(-1)?.text).toBe("rollback")
  })

  it("fails on a group without settings", async () => {
    const { venues } = repositoryAnswering(() => [])

    await expect(venues.change("group_1", async () => 1)).rejects.toThrow(
      "settings"
    )
  })

  it("finds only inside the group", async () => {
    const { result, queries } = await changing((venues) =>
      venues.find("venue_1")
    )

    expect(result).toEqual(arena)
    expect(queries[0]?.text).toContain(IN_GROUP)
    expect(queries[0]?.params).toEqual(["group_1", "venue_1"])
  })

  it("answers null when the group has no such venue", async () => {
    const { result } = await changing(
      (venues) => venues.find("venue_1"),
      () => []
    )

    expect(result).toBeNull()
  })

  it.each([
    [[["venue_1"]], true],
    [[], false],
  ])("tells whether the group has a default venue", async (rows, expected) => {
    const { result, queries } = await changing(
      (venues) => venues.hasDefault(),
      () => rows
    )

    expect(result).toBe(expected)
    expect(queries[0]?.text).toContain(
      `where ("venue"."group_id" = $1 and "venue"."is_default" = $2)`
    )
    expect(queries[0]?.params.slice(0, 2)).toEqual(["group_1", true])
  })

  it("creates in the group, with the vests as json", async () => {
    const { result, queries } = await changing((venues) =>
      venues.create({
        name: "Arena",
        address: null,
        mapsUrl: null,
        vestSet: VEST_SET,
        isDefault: true,
      })
    )

    expect(result).toEqual(arena)
    expect(queries[0]?.text).toMatch(/^insert into "venue" /)
    expect(queries[0]?.params).toEqual([
      "group_1",
      "Arena",
      null,
      null,
      JSON.stringify(VEST_SET),
      true,
    ])
  })

  it("updates only what changed, and only inside the group", async () => {
    const { result, queries } = await changing((venues) =>
      venues.update("venue_1", { address: null })
    )

    expect(result).toEqual(arena)
    expect(queries[0]?.text).toContain(
      `set "address" = $1, "updated_at" = $2 ` +
        `where ("venue"."group_id" = $3 and "venue"."id" = $4)`
    )
    expect(queries[0]?.params).toEqual([
      null,
      expect.any(String),
      "group_1",
      "venue_1",
    ])
  })

  it("takes the mark only from the default venue of the group", async () => {
    const { queries } = await changing((venues) => venues.unmarkDefault())

    expect(queries[0]?.text).toContain(
      `set "is_default" = $1, "updated_at" = $2 ` +
        `where ("venue"."group_id" = $3 and "venue"."is_default" = $4)`
    )
    expect(queries[0]?.params).toEqual([
      false,
      expect.any(String),
      "group_1",
      true,
    ])
  })

  it("deletes only inside the group", async () => {
    const { queries } = await changing((venues) => venues.delete("venue_1"))

    expect(queries[0]?.text).toBe(`delete from "venue" ${IN_GROUP}`)
    expect(queries[0]?.params).toEqual(["group_1", "venue_1"])
  })

  it.each([
    ["23503", true],
    ["57014", false],
  ])(
    "takes the failure %s for sessions in the history: %s (RN-013)",
    async (code, isHistory) => {
      const { error, end } = await changing(
        (venues) => venues.delete("venue_1"),
        (text) => {
          if (!text.startsWith("delete")) return []
          throw Object.assign(new Error("violates"), { code })
        }
      )

      expect(error).toBeInstanceOf(Error)
      expect(error instanceof VenueHasSessionsError).toBe(isHistory)
      expect(end?.text).toBe("rollback")
    }
  )
})
