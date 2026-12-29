import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import type { LockedGroupSettings } from "../application/ports/group-settings-repository.js"
import { SettingsBusyError } from "../domain/group-settings-errors.js"
import {
  DEFAULT_GROUP_SETTINGS,
  type EditableGroupSettings,
} from "../domain/group-settings.js"
import { DrizzleGroupSettingsRepository } from "./drizzle-group-settings-repository.js"

const COLUMNS = [
  ...["field_players_per_team", "max_teams"],
  ...["session_duration_min", "match_duration_min"],
  ...["changeover_enabled", "changeover_min"],
  ...["goalkeeper_mode", "rotation_mode", "leftover_policy"],
  ...["assists_enabled", "draw_mode"],
  ...["elo_k_factor", "initial_elo", "requires_approval"],
]

/** In the order of `COLUMNS`, because the driver answers by position. */
const ROW = [
  ...[4, 3, 60, 10, false, 2],
  ...["fixed", "two_in_a_row", "rotate_loser"],
  ...[true, "balanced", 32, 1200, false],
]

const VEST_SET = [{ name: "Amarelo", hex: "#F2C200", isDefault: true }]

const EDITABLE: EditableGroupSettings = {
  fieldPlayersPerTeam: 4,
  maxTeams: 3,
  sessionDurationMin: 60,
  matchDurationMin: 10,
  changeoverEnabled: false,
  changeoverMin: 2,
  goalkeeperMode: "fixed",
  rotationMode: "two_in_a_row",
  leftoverPolicy: "rotate_loser",
  assistsEnabled: true,
  drawMode: "balanced",
  eloKFactor: 32,
  requiresApproval: false,
}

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
  return { settings: new DrizzleGroupSettingsRepository(db), queries }
}

async function changing<Result>(
  work: (settings: LockedGroupSettings) => Promise<Result>,
  answer: (text: string) => unknown[][] = () => []
) {
  const { settings, queries } = repositoryAnswering((text) =>
    text.endsWith("for update") ? [ROW] : answer(text)
  )
  const outcome = await settings.change("group_1", work).then(
    (result) => ({ result, error: undefined }),
    (error: unknown) => ({ result: undefined, error })
  )
  const [begin, timeout, lock, ...rest] = queries
  return { ...outcome, begin, timeout, lock, end: rest.pop(), queries: rest }
}

describe("DrizzleGroupSettingsRepository.find (RN-002)", () => {
  it.each(["venue_1", null])(
    "reads the parameters of the group and the default venue %s",
    async (defaultVenueId) => {
      const { settings, queries } = repositoryAnswering(() => [
        [...ROW, defaultVenueId],
      ])

      await expect(settings.find("group_1")).resolves.toEqual({
        ...DEFAULT_GROUP_SETTINGS,
        defaultVenueId,
      })
      expect(queries).toHaveLength(1)
      const columns = COLUMNS.map((name) => `"group_settings"."${name}"`)
      expect(queries[0]?.text).toContain(
        `select ${columns.join(", ")}, "venue"."id" from "group_settings" ` +
          `left join "venue" on ("venue"."group_id" = "group_settings"."group_id" and "venue"."is_default" = $1) ` +
          `where "group_settings"."group_id" = $2`
      )
      expect(queries[0]?.params).toEqual([true, "group_1"])
    }
  )

  it("fails on a group without settings", async () => {
    const { settings } = repositoryAnswering(() => [])

    await expect(settings.find("group_1")).rejects.toThrow("settings")
  })
})

describe("DrizzleGroupSettingsRepository.change", () => {
  it("locks the settings of the group before anything else", async () => {
    const { result, begin, timeout, lock, end } = await changing(
      async ({ current }) => current
    )

    expect(result).toEqual(DEFAULT_GROUP_SETTINGS)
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
  ])("takes the failure %s for busy settings: %s", async (code, isBusy) => {
    const { settings, queries } = repositoryAnswering((text) => {
      if (!text.endsWith("for update")) return []
      throw Object.assign(new Error("refused"), { code })
    })

    const error = await settings
      .change("group_1", async () => null)
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(Error)
    expect(error instanceof SettingsBusyError).toBe(isBusy)
    expect(queries.at(-1)?.text).toBe("rollback")
  })

  it("fails on a group without settings", async () => {
    const { settings } = repositoryAnswering(() => [])

    await expect(settings.change("group_1", async () => 1)).rejects.toThrow(
      "settings"
    )
  })

  it.each([
    [[["venue_1", true, VEST_SET]], "venue_1"],
    [[], undefined],
  ])("finds the default venue of the group: %#", async (rows, id) => {
    const { result, queries } = await changing(
      (settings) => settings.findDefaultVenue(),
      () => rows
    )

    expect(result?.id).toBe(id)
    expect(queries[0]?.text).toContain(
      `where ("venue"."group_id" = $1 and "venue"."is_default" = $2)`
    )
    expect(queries[0]?.params).toEqual(["group_1", true])
  })

  it("finds a venue only when active and inside the group", async () => {
    const { result, queries } = await changing(
      (settings) => settings.findActiveVenue("venue_1"),
      () => [["venue_1", true, VEST_SET]]
    )

    expect(result).toEqual({
      id: "venue_1",
      isDefault: true,
      vestSet: VEST_SET,
    })
    expect(queries[0]?.text).toContain(
      `where (("venue"."group_id" = $1 and "venue"."id" = $2) and "venue"."archived_at" is null)`
    )
    expect(queries[0]?.params).toEqual(["group_1", "venue_1"])
  })

  it("answers null when there is no such venue", async () => {
    const { result } = await changing((settings) =>
      settings.findActiveVenue("venue_1")
    )

    expect(result).toBeNull()
  })

  it("takes the mark from the old default before giving it, only in the group", async () => {
    const { queries } = await changing((settings) =>
      settings.makeVenueDefault("venue_1")
    )

    expect(queries.map(({ text }) => text)).toEqual([
      expect.stringContaining(
        `where ("venue"."group_id" = $3 and "venue"."is_default" = $4)`
      ),
      expect.stringContaining(
        `where ("venue"."group_id" = $3 and "venue"."id" = $4)`
      ),
    ])
    expect(queries.map(({ params }) => params)).toEqual([
      [false, expect.any(String), "group_1", true],
      [true, expect.any(String), "group_1", "venue_1"],
    ])
  })

  it("saves every parameter of the group, without the initial ELO", async () => {
    const { result, queries } = await changing(
      (settings) => settings.save(EDITABLE),
      () => [ROW]
    )

    expect(result).toEqual(DEFAULT_GROUP_SETTINGS)
    const written = COLUMNS.filter((name) => name !== "initial_elo")
    const assignments = [...written, "updated_at"].map(
      (name, index) => `"${name}" = $${index + 1}`
    )
    const returned = COLUMNS.map((name) => `"${name}"`)
    expect(queries[0]?.text).toBe(
      `update "group_settings" set ${assignments.join(", ")} ` +
        `where "group_settings"."group_id" = $15 ` +
        `returning ${returned.join(", ")}`
    )
    expect(queries[0]?.params).toEqual([
      ...ROW.filter((value) => value !== 1200),
      expect.any(String),
      "group_1",
    ])
  })

  it("writes only the parameters that changed", async () => {
    const { queries } = await changing(
      (settings) => settings.save({ requiresApproval: true }),
      () => [ROW]
    )

    expect(queries[0]?.text).toMatch(
      /^update "group_settings" set "requires_approval" = \$1, "updated_at" = \$2 where "group_settings"."group_id" = \$3 returning/
    )
    expect(queries[0]?.params).toEqual([true, expect.any(String), "group_1"])
  })
})
