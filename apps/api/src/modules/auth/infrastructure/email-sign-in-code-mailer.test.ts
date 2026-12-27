import { describe, expect, it } from "vitest"
import type { Email } from "../../../kernel/email-sender.js"
import { EmailAddress } from "../domain/email-address.js"
import { EmailSignInCodeMailer } from "./email-sign-in-code-mailer.js"

const THIAGO = EmailAddress.parse("thiago@example.com")

describe("EmailSignInCodeMailer", () => {
  it("emails the code in Portuguese", async () => {
    const sent: Email[] = []

    await new EmailSignInCodeMailer({
      send: async (email) => void sent.push(email),
    }).send(THIAGO, "482913")

    expect(sent).toEqual([
      {
        to: "thiago@example.com",
        subject: "482913 é o seu código de acesso ao Meu Jogo",
        text: [
          "Seu código de acesso ao Meu Jogo é 482913.",
          "Ele vale por 5 minutos.",
          "Se você não pediu este código, ignore este e-mail.",
        ].join("\n\n"),
      },
    ])
  })

  it("fails when the email was not sent", async () => {
    const failure = new Error("refused")

    await expect(
      new EmailSignInCodeMailer({
        send: () => Promise.reject(failure),
      }).send(THIAGO, "482913")
    ).rejects.toBe(failure)
  })
})
