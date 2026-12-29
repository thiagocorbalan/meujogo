import { ESLint } from "eslint"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const apiRoot = fileURLToPath(new URL("../..", import.meta.url))
const eslint = new ESLint({ cwd: apiRoot })

async function layerErrors(filePath: string, source: string) {
  const [result] = await eslint.lintText(`${source}\nexport {}\n`, {
    filePath,
  })
  return (result?.messages ?? []).filter(
    (message) => message.ruleId === "layers/dependency-direction"
  )
}

const LIBRARIES = [
  'import { betterAuth } from "better-auth"',
  'import { emailOTP } from "better-auth/plugins/email-otp"',
  'import { drizzleAdapter } from "@better-auth/drizzle-adapter"',
  'import { Injectable } from "@nestjs/common"',
  'import { sql } from "drizzle-orm"',
  'import { Pool } from "pg"',
  'import { Resend } from "resend"',
  'import express from "express"',
  'import { Kysely } from "kysely"',
  'import { readFile } from "node:fs/promises"',
]

const OUTSIDE_INNER_LAYERS = [
  'import { x } from "../infrastructure/resend-sign-in-code-mailer.js"',
  'import { x } from "../presentation/me.controller.js"',
  'import { x } from "../../../db/database.js"',
  'import { x } from "../../../config/env.js"',
  'import { AuthModule } from "../auth.module.js"',
  'import { x } from "../domain/../infrastructure/x.js"',
  'import { x } from "./../../auth/infrastructure/x.js"',
  'import { x } from "../../groups/domain/group.js"',
  'export { x } from "../infrastructure/x.js"',
  'export * from "../presentation/x.js"',
  'const x = await import("../infrastructure/x.js")',
]

const APPLICATION = "src/modules/auth/application/example.ts"
const PORT = "src/modules/auth/application/ports/example.ts"
const DOMAIN = "src/modules/auth/domain/example.ts"
const INFRASTRUCTURE = "src/modules/auth/infrastructure/better-auth/example.ts"
const PRESENTATION = "src/modules/auth/presentation/example.ts"
const KERNEL = "src/kernel/example.ts"

describe("layer rule", () => {
  describe("application", () => {
    it.each([...LIBRARIES, ...OUTSIDE_INNER_LAYERS])(
      "forbids %s",
      async (source) => {
        expect(await layerErrors(APPLICATION, source)).toHaveLength(1)
      }
    )

    it.each([
      'import { x } from "./ports/session-reader.js"',
      'import { x } from "../domain/email-address.js"',
      'import type { Me } from "@meujogo/shared"',
      'import { drawTeams } from "@meujogo/engines"',
      'import { x } from "../application/../domain/x.js"',
    ])("allows %s", async (source) => {
      expect(await layerErrors(APPLICATION, source)).toEqual([])
    })

    it("lets a port reach the domain and the use cases", async () => {
      const source = [
        'import { EmailAddress } from "../../domain/email-address.js"',
        'import { x } from "../get-current-user.js"',
        'import { y } from "./session-reader.js"',
      ].join("\n")
      expect(await layerErrors(PORT, source)).toEqual([])
    })

    it("lets a nested folder reach the domain", async () => {
      expect(
        await layerErrors(
          "src/modules/auth/application/ports/mail/example.ts",
          'import { x } from "../../../domain/email-address.js"'
        )
      ).toEqual([])
    })

    it("forbids a port from reaching infrastructure", async () => {
      expect(
        await layerErrors(PORT, 'import { x } from "../../infrastructure/x.js"')
      ).toHaveLength(1)
    })
  })

  describe("domain", () => {
    it.each([
      ...LIBRARIES,
      ...OUTSIDE_INNER_LAYERS,
      'import { x } from "../application/get-current-user.js"',
      'import type { Me } from "@meujogo/shared"',
      'import { drawTeams } from "@meujogo/engines"',
    ])("forbids %s", async (source) => {
      expect(await layerErrors(DOMAIN, source)).toHaveLength(1)
    })

    it.each([
      'import { x } from "./email-address.js"',
      'import { x } from "../domain/auth-errors.js"',
    ])("allows %s", async (source) => {
      expect(await layerErrors(DOMAIN, source)).toEqual([])
    })

    it("lets a nested folder import its parent", async () => {
      expect(
        await layerErrors(
          "src/modules/auth/domain/values/example.ts",
          'import { x } from "../auth-errors.js"'
        )
      ).toEqual([])
    })

    it("lets its tests use vitest", async () => {
      expect(
        await layerErrors(
          "src/modules/auth/domain/example.test.ts",
          'import { it } from "vitest"'
        )
      ).toEqual([])
    })

    it("keeps vitest out of production files", async () => {
      expect(
        await layerErrors(DOMAIN, 'import { it } from "vitest"')
      ).toHaveLength(1)
    })
  })

  describe("adapters", () => {
    it.each([
      'import { x } from "../../presentation/domain-error-response.js"',
      'import { AuthModule } from "../../auth.module.js"',
    ])("forbids infrastructure from %s", async (source) => {
      expect(await layerErrors(INFRASTRUCTURE, source)).toHaveLength(1)
    })

    it.each([
      'import { x } from "../infrastructure/better-auth/create-auth.js"',
      'import { AuthModule } from "../auth.module.js"',
    ])("forbids presentation from %s", async (source) => {
      expect(await layerErrors(PRESENTATION, source)).toHaveLength(1)
    })

    it("lets infrastructure use libraries, application and the database", async () => {
      const source = [
        'import { betterAuth } from "better-auth"',
        'import { x } from "../../application/deliver-sign-in-code.js"',
        'import { db } from "../../../../db/database.js"',
      ].join("\n")
      expect(await layerErrors(INFRASTRUCTURE, source)).toEqual([])
    })

    it("lets presentation use Nest, application and the shared contracts", async () => {
      const source = [
        'import { Controller } from "@nestjs/common"',
        'import { x } from "../application/get-current-user.js"',
        'import { meSchema } from "@meujogo/shared"',
      ].join("\n")
      expect(await layerErrors(PRESENTATION, source)).toEqual([])
    })
  })

  describe("other modules", () => {
    it.each([
      ["domain", DOMAIN, "../../groups/domain/group.js"],
      ["application", APPLICATION, "../../groups/application/get-group.js"],
      ["infrastructure", INFRASTRUCTURE, "../../../groups/domain/group.js"],
      ["infrastructure", INFRASTRUCTURE, "../../../groups/groups.module.js"],
      ["presentation", PRESENTATION, "../../groups/presentation/x.js"],
      ["presentation", PRESENTATION, "../../groups/groups.module.js"],
    ])("are out of reach of %s", async (_layer, file, target) => {
      expect(
        await layerErrors(file, `import { x } from "${target}"`)
      ).toHaveLength(1)
    })
  })

  describe("kernel", () => {
    it.each([
      ["domain", DOMAIN, "../../../kernel/domain-error.js"],
      ["application", APPLICATION, "../../../kernel/domain-error.js"],
      ["infrastructure", INFRASTRUCTURE, "../../../../kernel/domain-error.js"],
      ["presentation", PRESENTATION, "../../../kernel/domain-error.js"],
      ["kernel", KERNEL, "./domain-error.js"],
    ])("is open to %s", async (_layer, file, target) => {
      expect(await layerErrors(file, `import { x } from "${target}"`)).toEqual(
        []
      )
    })

    it.each([
      ...LIBRARIES,
      'import type { Me } from "@meujogo/shared"',
      'import { it } from "vitest"',
      'import { x } from "../http/session.guard.js"',
      'import { x } from "../db/database.js"',
      'import { x } from "../http-error.js"',
      'import { x } from "../modules/auth/domain/auth-errors.js"',
      'import { AuthModule } from "../modules/auth/auth.module.js"',
    ])("forbids %s", async (source) => {
      expect(await layerErrors(KERNEL, source)).toHaveLength(1)
    })

    it("lets its tests use vitest", async () => {
      expect(
        await layerErrors(
          "src/kernel/example.test.ts",
          'import { it } from "vitest"'
        )
      ).toEqual([])
    })
  })

  it("leaves the composition root free", async () => {
    const source = [
      'import { x } from "./infrastructure/x.js"',
      'import { y } from "./presentation/y.js"',
    ].join("\n")
    expect(
      await layerErrors("src/modules/auth/auth.module.ts", source)
    ).toEqual([])
  })
})
