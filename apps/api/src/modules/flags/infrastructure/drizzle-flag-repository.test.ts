import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { FlagsBusyError } from "../domain/flag-errors.js"
import { DrizzleFlagRepository } from "./drizzle-flag-repository.js"

const CREATED_AT = "2026-12-27 12:00:00+00"
const DATE = new Date("2026-12-27T12:00:00Z")
const flagRow = (key: string, isOn = false) => [key, "Teste", isOn, CREATED_AT]
const NO_OVERRIDE = [null, null, null, null, null]

function repositoryAnswering(answer: (text: string) => unknown[][]) {
  const { db, queries } = databaseAnswering(answer)
  return {
    flags: new DrizzleFlagRepository(db),
    queries,
  }
}

const change = {
  key: "novo",
  groupId: "group_1",
  enabled: true,
  updatedBy: "founder",
}

const LOCK_FLAG = {
  text: `select "enabled_by_default" from "feature_flag" where "feature_flag"."key" = $1 for no key update`,
  params: ["novo"],
}
const LOCK_GROUP = {
  text: `select "id", "name" from "group" where "group"."id" = $1 for key share`,
  params: ["group_1"],
}
const OF_THE_GROUP = `("feature_flag_override"."flag_key" = $1 and "feature_flag_override"."group_id" = $2)`

const plain = (text: string) => ({ text, params: [] })

/** The statements of a transaction that does not wait more than a second for a lock. */
const inTurn = (...statements: { text: unknown; params: unknown[] }[]) => [
  plain("begin"),
  plain("set local lock_timeout = '1s'"),
  ...statements,
  plain("commit"),
]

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

  it("asks for one flag without its exceptions", async () => {
    const { flags, queries } = repositoryAnswering(() => [["novo"]])

    await expect(flags.exists("novo")).resolves.toBe(true)
    await expect(
      repositoryAnswering(() => []).flags.exists("novo")
    ).resolves.toBe(false)
    expect(queries).toEqual([
      {
        text: `select "key" from "feature_flag" where "feature_flag"."key" = $1`,
        params: ["novo"],
      },
    ])
  })

  it("leaves the first value to the database, and a taken key without an error", async () => {
    const { flags, queries } = repositoryAnswering(() => [])

    await expect(
      flags.create({ key: "novo", description: "Teste" })
    ).resolves.toBeNull()
    expect(queries).toEqual(
      inTurn({
        text:
          `insert into "feature_flag" ("key", "description", "enabled_by_default", "created_at") ` +
          `values ($1, $2, default, default) on conflict do nothing ` +
          `returning "key", "description", "enabled_by_default", "created_at"`,
        params: ["novo", "Teste"],
      })
    )
  })

  it("locks the flag to know the default before the change", async () => {
    const { flags, queries } = repositoryAnswering((text) => {
      if (text === LOCK_FLAG.text) return [[false]]
      return text.startsWith("select")
        ? [[...flagRow("novo", true), ...NO_OVERRIDE]]
        : []
    })

    await expect(flags.changeDefault("novo", true)).resolves.toMatchObject({
      flag: { key: "novo", enabledByDefault: true },
      previous: false,
    })
    expect(queries).toEqual(
      inTurn(
        LOCK_FLAG,
        {
          text: `update "feature_flag" set "enabled_by_default" = $1 where "feature_flag"."key" = $2`,
          params: [true, "novo"],
        },
        {
          text: expect.stringContaining(
            ` where "feature_flag"."key" = $1 order by `
          ),
          params: ["novo"],
        }
      )
    )
  })

  it("locks the flag and the group before the exception", async () => {
    const { flags, queries } = repositoryAnswering((text) => {
      if (text === LOCK_FLAG.text) return [[false]]
      if (text === LOCK_GROUP.text) return [["group_1", "Racha"]]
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
    expect(queries).toEqual(
      inTurn(
        LOCK_FLAG,
        LOCK_GROUP,
        {
          text: `select "enabled" from "feature_flag_override" where ${OF_THE_GROUP}`,
          params: ["novo", "group_1"],
        },
        {
          text:
            `insert into "feature_flag_override" ("flag_key", "group_id", "enabled", "updated_by", "updated_at") ` +
            `values ($1, $2, $3, $4, clock_timestamp()) on conflict ("flag_key","group_id") ` +
            `do update set "enabled" = $5, "updated_by" = $6, "updated_at" = clock_timestamp() ` +
            `returning "enabled", "updated_by", "updated_at"`,
          params: ["novo", "group_1", true, "founder", true, "founder"],
        }
      )
    )
  })

  it("writes nothing without the flag or the group", async () => {
    const withoutFlag = repositoryAnswering(() => [])
    const withoutGroup = repositoryAnswering((text) =>
      text === LOCK_FLAG.text ? [[false]] : []
    )

    await expect(withoutFlag.flags.setOverride(change)).resolves.toBeNull()
    await expect(
      withoutFlag.flags.changeDefault("novo", true)
    ).resolves.toBeNull()
    await expect(withoutFlag.flags.removeOverride(change)).resolves.toBeNull()
    await expect(withoutGroup.flags.setOverride(change)).resolves.toBeNull()

    expect(withoutFlag.queries).toEqual([
      ...inTurn(LOCK_FLAG),
      ...inTurn(LOCK_FLAG),
      ...inTurn(LOCK_FLAG),
    ])
    expect(withoutGroup.queries).toEqual(inTurn(LOCK_FLAG, LOCK_GROUP))
  })

  it.each([
    [[[true]], { previous: true }],
    [[], null],
  ])("removes only the flag with the key: %j", async (rows, removed) => {
    const { flags, queries } = repositoryAnswering((text) =>
      text.startsWith("delete") ? rows : []
    )

    await expect(flags.remove("novo")).resolves.toEqual(removed)
    expect(queries).toEqual(
      inTurn({
        text: `delete from "feature_flag" where "feature_flag"."key" = $1 returning "enabled_by_default"`,
        params: ["novo"],
      })
    )
  })

  it.each([
    [[[true]], { previous: true }],
    [[], null],
  ])(
    "locks the flag and removes only the exception of the group: %j",
    async (rows, removed) => {
      const { flags, queries } = repositoryAnswering((text) => {
        if (text === LOCK_FLAG.text) return [[false]]
        return text.startsWith("delete") ? rows : []
      })

      await expect(
        flags.removeOverride({ key: "novo", groupId: "group_1" })
      ).resolves.toEqual(removed)
      expect(queries).toEqual(
        inTurn(LOCK_FLAG, {
          text: `delete from "feature_flag_override" where ${OF_THE_GROUP} returning "enabled"`,
          params: ["novo", "group_1"],
        })
      )
    }
  )

  it.each([
    ["create", (flags) => flags.create({ key: "novo", description: "x" })],
    ["changeDefault", (flags) => flags.changeDefault("novo", true)],
    ["remove", (flags) => flags.remove("novo")],
    ["setOverride", (flags) => flags.setOverride(change)],
    ["removeOverride", (flags) => flags.removeOverride(change)],
  ] satisfies [string, (flags: DrizzleFlagRepository) => Promise<unknown>][])(
    "%s gives up when the turn takes too long, and lets another failure through",
    async (_name, write) => {
      const failingWith = (code: string) =>
        repositoryAnswering((text) => {
          if (/^(select|insert|delete)/.test(text)) {
            throw Object.assign(new Error("refused"), { code })
          }
          return []
        }).flags

      await expect(write(failingWith("55P03"))).rejects.toThrow(FlagsBusyError)
      await expect(write(failingWith("57014"))).rejects.not.toThrow(
        FlagsBusyError
      )
    }
  )
})
