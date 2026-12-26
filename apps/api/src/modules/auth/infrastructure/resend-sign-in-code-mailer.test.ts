import { describe, expect, it } from "vitest"
import { EmailAddress } from "../domain/email-address.js"
import {
  ResendSignInCodeMailer,
  type EmailSender,
} from "./resend-sign-in-code-mailer.js"

const FROM = "Meu Jogo <codigo@meujogo.app>"

function senderAnswering(error: { name: string; message: string } | null) {
  const calls: Parameters<EmailSender["send"]>[0][] = []
  const sender = {
    async send(payload: Parameters<EmailSender["send"]>[0]) {
      calls.push(payload)
      return error
        ? { data: null, error: { ...error, statusCode: 422 }, headers: null }
        : { data: { id: "email_1" }, error: null, headers: null }
    },
  } as unknown as EmailSender
  return { sender, calls }
}

describe("ResendSignInCodeMailer", () => {
  it("emails the code in Portuguese from the configured sender", async () => {
    const { sender, calls } = senderAnswering(null)

    await new ResendSignInCodeMailer(sender, FROM).send(
      EmailAddress.parse("thiago@example.com"),
      "482913"
    )

    expect(calls).toHaveLength(1)
    const payload = calls[0] as unknown as Record<string, string>
    expect(payload.from).toBe(FROM)
    expect(payload.to).toBe("thiago@example.com")
    expect(payload.subject).toContain("código")
    expect(payload.text).toContain("482913")
    expect(payload.text).toContain("5 minutos")
  })

  it("fails when Resend refuses, without echoing the code or the address", async () => {
    const { sender } = senderAnswering({
      name: "validation_error",
      message: "Invalid `to` field: thiago@example.com",
    })

    const sending = new ResendSignInCodeMailer(sender, FROM).send(
      EmailAddress.parse("thiago@example.com"),
      "482913"
    )

    await expect(sending).rejects.toThrow(/validation_error/)
    await expect(sending).rejects.not.toThrow(/482913|thiago@example\.com/)
  })
})
