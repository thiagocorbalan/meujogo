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
  'import { AuthModule } from "../auth.module.js"',
  'import express from "express"',
  'import { Kysely } from "kysely"',
  'import { readFile } from "node:fs/promises"',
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

  it("lets application import its own files and the shared contracts", async () => {
    const errors = await restrictedImports(
      "src/modules/auth/application/example.ts",
      [
        'import { x } from "./ports/session-reader.js"',
        'import { meSchema } from "@meujogo/shared"',
      ].join("\n")
    )
    expect(errors).toEqual([])
  })

  it("lets a port import the domain and its siblings", async () => {
    const errors = await restrictedImports(
      "src/modules/auth/application/ports/example.ts",
      [
        'import { EmailAddress } from "../../domain/email-address.js"',
        'import { x } from "../get-current-user.js"',
        'import { y } from "./session-reader.js"',
      ].join("\n")
    )
    expect(errors).toEqual([])
  })

  it("forbids a port from reaching outside the module layers", async () => {
    const errors = await restrictedImports(
      "src/modules/auth/application/ports/example.ts",
      'import { x } from "../../infrastructure/log-sign-in-code-mailer.js"'
    )
    expect(errors).toHaveLength(1)
  })

  it("lets tests in the inner layers use vitest", async () => {
    const errors = await restrictedImports(
      "src/modules/auth/domain/example.test.ts",
      'import { it } from "vitest"'
    )
    expect(errors).toEqual([])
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
