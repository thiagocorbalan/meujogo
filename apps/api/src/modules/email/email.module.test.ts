import { describe, expect, it } from "vitest"
import { createEmailSender } from "./email.module.js"
import { LogEmailSender } from "./infrastructure/log-email-sender.js"
import { ResendEmailSender } from "./infrastructure/resend-email-sender.js"

const resend = {
  RESEND_API_KEY: "re_key",
  EMAIL_FROM: "Meu Jogo <c@meujogo.app>",
}

describe("createEmailSender", () => {
  it("logs the emails in development without a Resend key", () => {
    expect(createEmailSender({ NODE_ENV: "development" })).toBeInstanceOf(
      LogEmailSender
    )
  })

  it.each(["development", "production"] as const)(
    "sends through Resend in %s when the key and the sender are set",
    (NODE_ENV) => {
      expect(createEmailSender({ NODE_ENV, ...resend })).toBeInstanceOf(
        ResendEmailSender
      )
    }
  )

  it.each(["production", "test"] as const)(
    "never falls back to the log in %s",
    (NODE_ENV) => {
      expect(() => createEmailSender({ NODE_ENV })).toThrow(/RESEND_API_KEY/)
    }
  )
})
