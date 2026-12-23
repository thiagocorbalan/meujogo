import { drizzle } from "drizzle-orm/node-postgres"
import { describe, expect, it } from "vitest"
import type { Env } from "../../../../config/env.js"
import { DATABASE_CASING } from "../../../../db/database.js"
import * as schema from "../../../../db/schema/index.js"
import type { SignInCodeRequest } from "../../application/deliver-sign-in-code.js"
import { SignInCodeRateLimitedError } from "../../domain/auth-errors.js"
import {
  IP_RATE_LIMITS,
  SIGN_IN_CODE_EMAIL_RATE_LIMIT,
  createAuth,
} from "./create-auth.js"

const devEnv: Env = {
  NODE_ENV: "development",
  DATABASE_URL: "postgres://u:p@localhost/db",
  PORT: 5000,
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:5000",
  WEB_ORIGIN: "http://localhost:8080",
}

type Execute = (request: SignInCodeRequest) => Promise<void>

function authWith(env: Partial<Env> = {}, execute: Execute = async () => {}) {
  return createAuth({
    db: drizzle.mock({ schema, casing: DATABASE_CASING }),
    env: { ...devEnv, ...env },
    deliverSignInCode: { execute },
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

  it("answers 429 with a stable code when the address hit its limit", async () => {
    const send = sendVerificationOTP(async () => {
      throw new SignInCodeRateLimitedError()
    })

    await expect(send("thiago@example.com", "482913")).rejects.toMatchObject({
      statusCode: 429,
      body: { code: "sign_in_code_rate_limited" },
    })
  })

  it("lets unexpected failures through untouched", async () => {
    const failure = new Error("smtp down")
    const send = sendVerificationOTP(async () => {
      throw failure
    })

    await expect(send("thiago@example.com", "482913")).rejects.toBe(failure)
  })

  it("keeps the per-address window inside the windows Better Auth retains", () => {
    const longest = Math.max(
      ...Object.values(IP_RATE_LIMITS).map((rule) => rule.window)
    )
    expect(SIGN_IN_CODE_EMAIL_RATE_LIMIT.window).toBeLessThanOrEqual(longest)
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
