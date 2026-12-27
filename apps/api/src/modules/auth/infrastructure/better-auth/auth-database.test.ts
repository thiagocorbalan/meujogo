import type { drizzleAdapter } from "@better-auth/drizzle-adapter"
import { DrizzleQueryError } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { withPostgresRefusals } from "./auth-database.js"

type CreateAdapter = ReturnType<typeof drizzleAdapter>

const refusal = (code: string) =>
  new DrizzleQueryError("insert", [], Object.assign(new Error(), { code }))

function creating(model: string, error: Error) {
  const createAdapter = (() => ({
    create: () => Promise.reject(error),
  })) as unknown as CreateAdapter
  return withPostgresRefusals(createAdapter)({}).create({ model, data: {} })
}

describe("withPostgresRefusals", () => {
  it("answers 409 to the second of two enrollments at once", async () => {
    await expect(creating("twoFactor", refusal("23505"))).rejects.toMatchObject(
      { status: "CONFLICT", body: { code: "conflict" } }
    )
  })

  it.each(["session", "account", "twoFactor"])(
    "answers 401 when the account is deleted before its %s is kept",
    async (model) => {
      await expect(creating(model, refusal("23503"))).rejects.toMatchObject({
        status: "UNAUTHORIZED",
        body: { code: "unauthenticated" },
      })
    }
  )

  it.each([
    ["session", refusal("23505")],
    ["twoFactor", refusal("57014")],
  ])("lets every other failure of %s through", async (model, error) => {
    await expect(creating(model, error)).rejects.toBe(error)
  })
})
