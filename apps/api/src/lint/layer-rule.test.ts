import { ESLint } from "eslint"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const apiRoot = fileURLToPath(new URL("../..", import.meta.url))
const eslint = new ESLint({ cwd: apiRoot })

async function restrictedImports(filePath: string, source: string) {
  const [result] = await eslint.lintText(`${source}\nexport {}\n`, {
    filePath,
  })
  return (result?.messages ?? []).filter(
    (message) => message.ruleId === "no-restricted-imports"
  )
}

const OUTER_IMPORTS = [
  'import { betterAuth } from "better-auth"',
  'import { emailOTP } from "better-auth/plugins/email-otp"',
  'import { drizzleAdapter } from "@better-auth/drizzle-adapter"',
  'import { Injectable } from "@nestjs/common"',
  'import { sql } from "drizzle-orm"',
  'import { Pool } from "pg"',
  'import { Resend } from "resend"',
  'import { x } from "../infrastructure/resend-sign-in-code-mailer.js"',
  'import { x } from "../presentation/me.controller.js"',
  'import { x } from "../../../db/database.js"',
]

describe("layer rule", () => {
  it.each(OUTER_IMPORTS)("forbids application from %s", async (source) => {
    const errors = await restrictedImports(
      "src/modules/auth/application/example.ts",
      source
    )
    expect(errors).toHaveLength(1)
  })

  it.each([
    ...OUTER_IMPORTS,
    'import { x } from "../application/get-current-user.js"',
  ])("forbids domain from %s", async (source) => {
    const errors = await restrictedImports(
      "src/modules/auth/domain/example.ts",
      source
    )
    expect(errors).toHaveLength(1)
  })

  it("lets application import the domain", async () => {
    const errors = await restrictedImports(
      "src/modules/auth/application/example.ts",
      'import { EmailAddress } from "../domain/email-address.js"'
    )
    expect(errors).toEqual([])
  })

  it("forbids infrastructure from importing presentation", async () => {
    const errors = await restrictedImports(
      "src/modules/auth/infrastructure/better-auth/example.ts",
      'import { x } from "../../presentation/domain-error-response.js"'
    )
    expect(errors).toHaveLength(1)
  })

  it("forbids presentation from importing infrastructure", async () => {
    const errors = await restrictedImports(
      "src/modules/auth/presentation/example.ts",
      'import { x } from "../infrastructure/better-auth/create-auth.js"'
    )
    expect(errors).toHaveLength(1)
  })

  it("lets infrastructure import the libraries", async () => {
    const errors = await restrictedImports(
      "src/modules/auth/infrastructure/example.ts",
      'import { betterAuth } from "better-auth"'
    )
    expect(errors).toEqual([])
  })
})
