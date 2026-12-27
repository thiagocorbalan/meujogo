import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleFlagRepository } from "./drizzle-flag-repository.js"

const CREATED_AT = "2026-12-27 12:00:00+00"
const DATE = new Date("2026-12-27T12:00:00Z")
const flagRow = (key: string, isOn = false) => [key, "Teste", isOn, CREATED_AT]
const NO_OVERRIDE = [null, null, null, null, null]

function repositoryAnswering(answer: (text: string) => unknown[][]) {
  const { db, queries } = databaseAnswering(answer)
  return {
    flags: new DrizzleFlagRepository(db),
    /** The verb, the table and the lock of each statement. */
    statements: () =>
      queries.map(({ text }) => {
        const table = /(?:from|into|update) ("\w+")/.exec(text)?.[1]
        const lock = / (for [a-z ]+)$/.exec(text)?.[1]
        return [text.split(" ")[0], table, lock].filter(Boolean).join(" ")
      }),
    queries,
  }
}

const change = {
  key: "novo",
  groupId: "group_1",
  enabled: true,
  updatedBy: "founder",
}

describe("DrizzleFlagRepository", () => {
  it("gathers the exceptions of each flag", async () => {
    const { flags } = repositoryAnswering(() => [
      [...flagRow("a", true), true, "founder", CREATED_AT, "g1", "Pelada"],
      [...flagRow("a", true), false, null, CREATED_AT, "g2", "Racha"],
      [...flagRow("b"), ...NO_OVERRIDE],
    ])

    await expect(flags.list()).resolves.toEqual([
      {
        key: "a",
        description: "Teste",
        enabledByDefault: true,
        createdAt: DATE,
        overrides: [
          {
            group: { id: "g1", name: "Pelada" },
            enabled: true,
            updatedBy: "founder",
            updatedAt: DATE,
          },
          {
            group: { id: "g2", name: "Racha" },
            enabled: false,
            updatedBy: null,
            updatedAt: DATE,
          },
        ],
      },
      {
        key: "b",
        description: "Teste",
        enabledByDefault: false,
        createdAt: DATE,
        overrides: [],
      },
    ])
  })

  it("leaves the first value to the database, and a taken key without an error", async () => {
    const { flags, queries } = repositoryAnswering(() => [])

    await expect(
      flags.create({ key: "novo", description: "Teste" })
    ).resolves.toBeNull()
    expect(queries[0]?.text).toContain(
      `values ($1, $2, default, default) on conflict do nothing`
    )
  })

  it("locks the flag to know the default before the change", async () => {
    const { flags, statements } = repositoryAnswering((text) => {
      if (text.endsWith("for update")) return [[false]]
      return text.startsWith("select")
        ? [[...flagRow("novo", true), ...NO_OVERRIDE]]
        : []
    })

    await expect(flags.changeDefault("novo", true)).resolves.toMatchObject({
      flag: { key: "novo", enabledByDefault: true },
      previous: false,
    })
    expect(statements()).toEqual([
      "begin",
      `select "feature_flag" for update`,
      `update "feature_flag"`,
      `select "feature_flag"`,
      "commit",
    ])
  })

  it("locks the flag and the group before the exception", async () => {
    const { flags, statements } = repositoryAnswering((text) => {
      if (text.endsWith("for update")) return [[false]]
      if (text.endsWith("for key share")) return [["group_1", "Racha"]]
      if (text.startsWith("insert")) return [[true, "founder", CREATED_AT]]
      return text.startsWith("select") ? [[false]] : []
    })

    await expect(flags.setOverride(change)).resolves.toEqual({
      override: {
        group: { id: "group_1", name: "Racha" },
        enabled: true,
        updatedBy: "founder",
        updatedAt: DATE,
      },
      previous: false,
    })
    expect(statements()).toEqual([
      "begin",
      `select "feature_flag" for update`,
      `select "group" for key share`,
      `select "feature_flag_override"`,
      `insert "feature_flag_override"`,
      "commit",
    ])
  })

  it.each([
    ["flag", () => []],
    ["group", (text: string) => (text.endsWith("for update") ? [[false]] : [])],
  ])("writes nothing without the %s", async (_missing, answer) => {
    const { flags, statements } = repositoryAnswering(answer)

    await expect(flags.setOverride(change)).resolves.toBeNull()
    expect(
      statements().filter((text) => /^(insert|update)/.test(text))
    ).toEqual([])
  })

  it("tells what it removes, and when there is nothing to remove", async () => {
    const some = repositoryAnswering(() => [[true]]).flags
    const none = repositoryAnswering(() => []).flags

    await expect(some.remove("novo")).resolves.toEqual({ previous: true })
    await expect(some.removeOverride(change)).resolves.toEqual({
      previous: true,
    })
    await expect(none.remove("novo")).resolves.toBeNull()
    await expect(none.removeOverride(change)).resolves.toBeNull()
  })
})
