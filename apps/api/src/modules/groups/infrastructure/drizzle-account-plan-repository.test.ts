import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import { DrizzleAccountPlanRepository } from "./drizzle-account-plan-repository.js"

function repositoryAnswering(answer: (text: string) => unknown[][]) {
  const queries: { text: string; params: unknown[] }[] = []
  const query = async ({ text }: { text: string }, params: unknown[]) => {
    queries.push({ text, params })
    return { rows: answer(text) }
  }
  const db = drizzle({
    client: { query } as unknown as Pool,
    schema,
    casing: DATABASE_CASING,
  })
  return { plans: new DrizzleAccountPlanRepository(db), queries }
}

const failingWith = (code: string) =>
  repositoryAnswering(() => {
    throw Object.assign(new Error("refused"), { code })
  })

describe("DrizzleAccountPlanRepository", () => {
  it("reads the groups of the account", async () => {
    const { plans } = repositoryAnswering((text) =>
      text.includes("count(*)") ? [[1]] : [[2]]
    )

    await expect(plans.readOwnership("user_1")).resolves.toEqual({
      ownedGroups: 1,
      maxGroupsOwned: 2,
    })
  })

  it.each([
    [[["user_1"]], true],
    [[], false],
  ])("tells whether the account is on the waitlist", async (rows, expected) => {
    const { plans, queries } = repositoryAnswering(() => rows)

    await expect(plans.isOnWaitlist("user_1")).resolves.toBe(expected)
    expect(queries[0]?.params).toEqual(["user_1"])
  })

  it("keeps the first line when the account joins again", async () => {
    const { plans, queries } = repositoryAnswering(() => [])

    await plans.joinWaitlist("user_1")

    expect(queries).toEqual([
      {
        text: `insert into "pro_waitlist" ("user_id", "created_at") values ($1, default) on conflict do nothing`,
        params: ["user_1"],
      },
    ])
  })

  it("asks for a new session when the account is gone", async () => {
    await expect(
      failingWith("23503").plans.joinWaitlist("user_1")
    ).rejects.toBeInstanceOf(UnauthenticatedError)
  })

  it("lets any other failure through", async () => {
    await expect(
      failingWith("57014").plans.joinWaitlist("user_1")
    ).rejects.not.toBeInstanceOf(UnauthenticatedError)
  })
})
