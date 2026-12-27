import { DrizzleQueryError } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { isForeignKeyViolation } from "./postgres-error.js"

function failedWith(code: string) {
  const driverError = Object.assign(new Error("refused"), { code })
  return new DrizzleQueryError("delete from x", [], driverError)
}

describe("isForeignKeyViolation", () => {
  it("knows the violation behind the error of Drizzle", () => {
    expect(isForeignKeyViolation(failedWith("23503"))).toBe(true)
  })

  it.each([
    failedWith("23505"),
    failedWith("57014"),
    new Error("no cause"),
    new Error("cause without a code", { cause: new Error("x") }),
    { cause: { code: "23503" } },
    "23503",
    null,
    undefined,
  ])("does not take %o for it", (error) => {
    expect(isForeignKeyViolation(error)).toBe(false)
  })
})
