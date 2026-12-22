import { describe, expect, it } from "vitest"
import { validateEnv } from "./env.js"

const DATABASE_URL = "postgres://meujogo:meujogo@localhost:5433/meujogo"

describe("validateEnv", () => {
  it("accepts a postgres DATABASE_URL and defaults PORT to 5000", () => {
    expect(validateEnv({ DATABASE_URL, PORT: "5000" })).toEqual({
      DATABASE_URL,
      PORT: 5000,
    })
    expect(validateEnv({ DATABASE_URL })).toEqual({ DATABASE_URL, PORT: 5000 })
  })

  it("accepts the postgresql scheme", () => {
    const url = "postgresql://u:p@db:5432/app"
    expect(validateEnv({ DATABASE_URL: url }).DATABASE_URL).toBe(url)
  })

  it("fails without DATABASE_URL", () => {
    expect(() => validateEnv({ PORT: "5000" })).toThrow(/DATABASE_URL/)
  })

  it("fails when DATABASE_URL is not a postgres URL", () => {
    expect(() => validateEnv({ DATABASE_URL: "mysql://u:p@h/db" })).toThrow(
      /DATABASE_URL/
    )
    expect(() => validateEnv({ DATABASE_URL: "" })).toThrow(/DATABASE_URL/)
  })

  it("fails when PORT is not a port number", () => {
    expect(() => validateEnv({ DATABASE_URL, PORT: "abc" })).toThrow(/PORT/)
  })

  it("never echoes variable values in the error", () => {
    const secret = "postgres://admin:s3cr3t-pass@prod-host:5432/app"
    let message = ""
    try {
      validateEnv({ DATABASE_URL: secret, PORT: "not-a-port-xyz" })
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toMatch(/PORT/)
    expect(message).not.toContain("s3cr3t-pass")
    expect(message).not.toContain("not-a-port-xyz")

    try {
      validateEnv({ DATABASE_URL: "mysql://root:hunter2@h/db" })
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toMatch(/DATABASE_URL/)
    expect(message).not.toContain("hunter2")
  })
})
