import { describe, expect, it } from "vitest"
import type { Env } from "../../config/env.js"
import { createSignInCodeMailer } from "./auth.module.js"
import { LogSignInCodeMailer } from "./infrastructure/log-sign-in-code-mailer.js"
import { ResendSignInCodeMailer } from "./infrastructure/resend-sign-in-code-mailer.js"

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

const resend = {
  RESEND_API_KEY: "re_key",
  EMAIL_FROM: "Meu Jogo <c@meujogo.app>",
}

describe("createSignInCodeMailer", () => {
  it("logs the code in development without a Resend key", () => {
    expect(createSignInCodeMailer(devEnv)).toBeInstanceOf(LogSignInCodeMailer)
  })

  it("sends through Resend when the key and sender are set", () => {
    expect(createSignInCodeMailer({ ...devEnv, ...resend })).toBeInstanceOf(
      ResendSignInCodeMailer
    )
    expect(
      createSignInCodeMailer({ ...devEnv, ...resend, NODE_ENV: "production" })
    ).toBeInstanceOf(ResendSignInCodeMailer)
  })

  it.each(["production", "test"] as const)(
    "never falls back to the log in %s",
    (NODE_ENV) => {
      expect(() => createSignInCodeMailer({ ...devEnv, NODE_ENV })).toThrow(
        /RESEND_API_KEY/
      )
    }
  )
})
