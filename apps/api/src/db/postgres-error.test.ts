import { DrizzleQueryError } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import {
  isDeadlock,
  isForeignKeyViolation,
  isLockTimeout,
  isUniqueViolation,
} from "./postgres-error.js"

function failedWith(code: string, constraint?: string) {
  const driverError = Object.assign(new Error("refused"), { code, constraint })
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

describe("isForeignKeyViolation of one key", () => {
  it.each([
    ["23503", "wanted_fk", true],
    ["23503", "other_fk", false],
    ["23503", undefined, false],
    ["23505", "wanted_fk", false],
  ])("answers %s on %s with %s", (code, constraint, expected) => {
    expect(
      isForeignKeyViolation(failedWith(code, constraint), "wanted_fk")
    ).toBe(expected)
  })
})

describe("isLockTimeout", () => {
  it.each([
    ["55P03", true],
    ["23503", false],
    ["57014", false],
  ])("answers the code %s with %s", (code, expected) => {
    expect(isLockTimeout(failedWith(code))).toBe(expected)
  })
})

describe("isDeadlock", () => {
  it.each([
    ["40P01", true],
    ["55P03", false],
  ])("answers the code %s with %s", (code, expected) => {
    expect(isDeadlock(failedWith(code))).toBe(expected)
  })
})

describe("isUniqueViolation", () => {
  it.each([
    ["23505", true],
    ["23503", false],
    ["55P03", false],
  ])("answers the code %s with %s", (code, expected) => {
    expect(isUniqueViolation(failedWith(code))).toBe(expected)
  })
})

describe("isUniqueViolation of one key", () => {
  it.each([
    ["23505", "wanted_idx", true],
    ["23505", "other_idx", false],
    ["23505", undefined, false],
    ["23503", "wanted_idx", false],
  ])("answers %s on %s with %s", (code, constraint, expected) => {
    expect(isUniqueViolation(failedWith(code, constraint), "wanted_idx")).toBe(
      expected
    )
  })
})
