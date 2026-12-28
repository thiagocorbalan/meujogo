import { describe, expect, it } from "vitest"
import { createEmailSender } from "./email.module.js"
import { LogEmailSender } from "./infrastructure/log-email-sender.js"
import { ResendEmailSender } from "./infrastructure/resend-email-sender.js"
import { SmtpEmailSender } from "./infrastructure/smtp-email-sender.js"

const resend = {
  RESEND_API_KEY: "re_key",
  EMAIL_FROM: "Meu Jogo <c@meujogo.app>",
}

const smtp = { SMTP_HOST: "localhost", SMTP_PORT: 1025 }

describe("createEmailSender", () => {
  it("logs the emails in development without Resend and SMTP", () => {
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

  it.each([
    ["without a Resend key", {}],
    ["with the sender only", { EMAIL_FROM: resend.EMAIL_FROM }],
    ["with the Resend key only", { RESEND_API_KEY: resend.RESEND_API_KEY }],
  ])("sends through SMTP in development %s", (_case, env) => {
    expect(
      createEmailSender({ NODE_ENV: "development", ...smtp, ...env })
    ).toBeInstanceOf(SmtpEmailSender)
  })

  it("prefers Resend to SMTP", () => {
    expect(
      createEmailSender({ NODE_ENV: "development", ...smtp, ...resend })
    ).toBeInstanceOf(ResendEmailSender)
  })

  it.each([
    [undefined, "Meu Jogo <nao-responda@meujogo.localhost>"],
    [resend.EMAIL_FROM, resend.EMAIL_FROM],
  ])("with EMAIL_FROM %s, sends through SMTP from %s", (EMAIL_FROM, from) => {
    expect(
      createEmailSender({ NODE_ENV: "development", ...smtp, EMAIL_FROM })
    ).toHaveProperty("from", from)
  })

  it.each(["production", "test"] as const)("refuses SMTP in %s", (NODE_ENV) => {
    expect(() => createEmailSender({ NODE_ENV, ...smtp })).toThrow(
      /RESEND_API_KEY/
    )
  })

  it.each(["production", "test"] as const)(
    "never falls back to the log in %s",
    (NODE_ENV) => {
      expect(() => createEmailSender({ NODE_ENV })).toThrow(/RESEND_API_KEY/)
    }
  )
})
