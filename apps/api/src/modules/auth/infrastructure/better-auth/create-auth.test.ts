import { drizzle } from "drizzle-orm/node-postgres"
import { describe, expect, it } from "vitest"
import type { Env } from "../../../../config/env.js"
import { DATABASE_CASING } from "../../../../db/database.js"
import * as schema from "../../../../db/schema/index.js"
import type { SignInCodeRequest } from "../../application/deliver-sign-in-code.js"
import { SignInCodeRateLimitedError } from "../../domain/auth-errors.js"
import { SIGN_IN_CODE_EMAIL_RATE_LIMIT } from "../../domain/sign-in-code.js"
import {
  TOTP_ATTEMPT_RATE_LIMIT,
  TOTP_CODE_USE_LIMIT,
} from "../../domain/totp.js"
import { authDatabase } from "./auth-database.js"
import { IP_RATE_LIMITS, createAuth } from "./create-auth.js"

const devEnv: Env = {
  NODE_ENV: "development",
  DATABASE_URL: "postgres://u:p@localhost/db",
  PORT: 5000,
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:5000",
  WEB_ORIGIN: "http://localhost:8080",
  AUTH_IP_ADDRESS_HEADERS: ["x-forwarded-for"],
  UPLOADS_DIR: "uploads",
  ADMIN_ACCESS_WINDOW_SECONDS: 900,
}

type Execute = (request: SignInCodeRequest) => Promise<void>
type ConsumeQuota = (email: string) => Promise<void>

function authWith(
  env: Partial<Env> = {},
  execute: Execute = async () => {},
  consumeQuota: ConsumeQuota = async () => {}
) {
  return createAuth({
    database: authDatabase(drizzle.mock({ schema, casing: DATABASE_CASING })),
    env: { ...devEnv, ...env },
    deliverSignInCode: { execute },
    consumeSignInCodeQuota: { execute: consumeQuota },
    totp: {
      authorizeEnrollment: { execute: () => {} },
      consumeAttempt: { execute: async () => {} },
      acceptCode: { execute: async () => {} },
    },
    translateDomainError: (error) => ({
      status: 429,
      body: { code: error.code, message: "Espere." },
    }),
  })
}

function sendVerificationOTP(execute: Execute) {
  const plugin = authWith({}, execute).options.plugins.find(
    (p) => p.id === "email-otp"
  ) as unknown as {
    options: {
      sendVerificationOTP: (data: {
        email: string
        otp: string
        type: "sign-in"
      }) => Promise<void>
    }
  }
  return (email: string, otp: string) =>
    plugin.options.sendVerificationOTP({ email, otp, type: "sign-in" })
}

describe("createAuth", () => {
  it("delivers the sign-in code through the use case", async () => {
    const delivered: SignInCodeRequest[] = []
    const send = sendVerificationOTP(async (request) => {
      delivered.push(request)
    })

    await send("thiago@example.com", "482913")

    expect(delivered).toEqual([{ email: "thiago@example.com", code: "482913" }])
  })

  it("refuses with 429 and a stable code before issuing a code over the limit", async () => {
    const delivered: SignInCodeRequest[] = []
    const auth = authWith(
      {},
      async (request) => {
        delivered.push(request)
      },
      async () => {
        throw new SignInCodeRateLimitedError()
      }
    )

    await expect(
      auth.api.sendVerificationOTP({
        body: { email: "thiago@example.com", type: "sign-in" },
      })
    ).rejects.toMatchObject({
      statusCode: 429,
      body: { code: "sign_in_code_rate_limited" },
    })
    expect(delivered).toEqual([])
  })

  it("counts the quota with the requested address", async () => {
    const counted: string[] = []
    const auth = authWith(
      {},
      async () => {},
      async (email) => {
        counted.push(email)
        throw new SignInCodeRateLimitedError()
      }
    )

    await auth.api
      .sendVerificationOTP({
        body: { email: "thiago@example.com", type: "sign-in" },
      })
      .catch(() => {})

    expect(counted).toEqual(["thiago@example.com"])
  })

  it("leaves the other endpoints out of the quota", async () => {
    const counted: string[] = []
    const auth = authWith(
      {},
      async () => {},
      async (email) => {
        counted.push(email)
      }
    )

    await auth.api.ok()

    expect(counted).toEqual([])
  })

  it("keeps the per-address window inside the windows Better Auth retains", () => {
    const longest = Math.max(
      ...Object.values(IP_RATE_LIMITS).map((rule) => rule.window)
    )
    expect(SIGN_IN_CODE_EMAIL_RATE_LIMIT.window).toBeLessThanOrEqual(longest)
  })

  it("retains the TOTP rows for their whole 15 minutes", () => {
    const longest = Math.max(
      ...Object.values(IP_RATE_LIMITS).map((rule) => rule.window)
    )

    expect(longest).toBeGreaterThanOrEqual(15 * 60)
    expect(TOTP_ATTEMPT_RATE_LIMIT).toEqual({ window: 15 * 60, max: 10 })
    expect(TOTP_CODE_USE_LIMIT).toEqual({ window: 90, max: 1 })
  })

  it("stores rate limits in the database and encrypts OAuth tokens", () => {
    const { options } = authWith()

    expect(options.rateLimit).toMatchObject({
      enabled: true,
      storage: "database",
    })
    expect(options.account?.encryptOAuthTokens).toBe(true)
    expect(options.emailAndPassword?.enabled).toBe(false)
    expect(options.trustedOrigins).toEqual(["http://localhost:8080"])
  })

  it.each(["create", "update"] as const)(
    "discards the provider ID token on account %s",
    async (operation) => {
      const { before } = authWith().options.databaseHooks.account[operation]

      const result = await before()

      expect(result).toEqual({ data: { idToken: null } })
    }
  )

  it.each(["/callback/:id", "/sign-in/social"])(
    "keeps the profile that Google gives on %s",
    async (path) => {
      const { before } = authWith().options.databaseHooks.user.create

      await expect(before({}, { path })).resolves.toBeUndefined()
    }
  )

  it("enables Google only when both credentials are set", () => {
    expect(authWith().options.socialProviders).toEqual({})
    expect(
      authWith({ GOOGLE_CLIENT_ID: "id" }).options.socialProviders
    ).toEqual({})
    expect(
      authWith({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" })
        .options.socialProviders?.google
    ).toMatchObject({ clientId: "id" })
  })

  it("closes the password endpoints of the code plugin", async () => {
    const auth = authWith()

    for (const path of [
      "/email-otp/request-password-reset",
      "/forget-password/email-otp",
      "/email-otp/reset-password",
    ]) {
      const response = await auth.handler(
        new Request(`http://localhost:5000/api/auth${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        })
      )
      expect(response.status, path).toBe(404)
    }
  })

  it("limits checking a code per IP like signing in with it", () => {
    expect(IP_RATE_LIMITS["/email-otp/check-verification-otp"]).toEqual(
      IP_RATE_LIMITS["/sign-in/email-otp"]
    )
  })

  it("reads the client IP from the configured headers", () => {
    expect(
      authWith({ AUTH_IP_ADDRESS_HEADERS: ["cf-connecting-ip"] }).options
        .advanced?.ipAddress?.ipAddressHeaders
    ).toEqual(["cf-connecting-ip"])
  })

  it("keeps the cookie host-only and insecure only in development", () => {
    const { advanced } = authWith().options

    expect(advanced?.useSecureCookies).toBe(false)
    expect(advanced?.crossSubDomainCookies).toBeUndefined()
  })

  it("shares a secure cookie across subdomains when a domain is set", () => {
    const { advanced } = authWith({
      NODE_ENV: "production",
      AUTH_COOKIE_DOMAIN: ".meujogo.app",
    }).options

    expect(advanced?.useSecureCookies).toBe(true)
    expect(advanced?.crossSubDomainCookies).toEqual({
      enabled: true,
      domain: ".meujogo.app",
    })
  })
})
