import { describe, expect, it } from "vitest"
import {
  AccountNotFoundError,
  AnotherSuperadminError,
  InvalidEmailAddressError,
} from "../domain/auth-errors.js"
import { promoteSuperadminCommand } from "./promote-superadmin.command.js"

const URL = "postgres://owner:secret-password@db.example/app"

const run = (args: string[], execute: () => Promise<never> | Promise<string>) =>
  promoteSuperadminCommand(args, {
    execute: execute as () => Promise<"promoted" | "already_superadmin">,
  })

const failingWith = (error: Error) => () => Promise.reject(error)

describe("promoteSuperadminCommand", () => {
  it.each(["promoted", "already_superadmin"])(
    "succeeds when the account is %s",
    async (outcome) => {
      const result = await run(["founder@example.com"], async () => outcome)

      expect(result.exitCode).toBe(0)
    }
  )

  it("tells to sign in again only after promoting", async () => {
    const messageOf = async (outcome: string) =>
      (await run(["founder@example.com"], async () => outcome)).message

    expect(await messageOf("promoted")).toMatch(/Entre de novo/)
    expect(await messageOf("already_superadmin")).not.toMatch(/Entre de novo/)
  })

  it.each([
    [new AccountNotFoundError(), /Não há conta/],
    [new AnotherSuperadminError(), /outro superadmin/],
    [new InvalidEmailAddressError(), /Uso:/],
  ])("explains %o", async (error, message) => {
    const result = await run(["a@example.com"], failingWith(error))

    expect(result.exitCode).toBe(1)
    expect(result.message).toMatch(message)
  })

  it.each([[[]], [["a@example.com", "b@example.com"]]])(
    "shows the usage with the arguments %o",
    async (args) => {
      const result = await run(args, async () => "promoted")

      expect(result).toMatchObject({
        exitCode: 1,
        message: expect.stringMatching(/Uso:/) as string,
      })
    }
  )

  it("never shows the connection when the database fails", async () => {
    const driverError = Object.assign(new Error(`connect ${URL}`), {
      code: "ECONNREFUSED",
    })
    const error = new Error(`Failed query on ${URL}`, { cause: driverError })

    const result = await run(["a@example.com"], failingWith(error))

    expect(result.exitCode).toBe(1)
    expect(result.message).toContain("ECONNREFUSED")
    expect(result.message).not.toContain("secret-password")
    expect(result.message).not.toContain("db.example")
  })
})
