import { describe, expect, it } from "vitest"
import { ResendEmailSender, type ResendEmails } from "./resend-email-sender.js"

const FROM = "Meu Jogo <codigo@meujogo.app>"
const EMAIL = {
  to: "thiago@example.com",
  subject: "482913 é o seu código",
  text: "Seu código é 482913.",
}

function emailsAnswering(error: { name: string; message: string } | null) {
  const calls: unknown[] = []
  const emails = {
    async send(payload: unknown) {
      calls.push(payload)
      return error
        ? { data: null, error: { ...error, statusCode: 422 }, headers: null }
        : { data: { id: "email_1" }, error: null, headers: null }
    },
  } as unknown as ResendEmails
  return { emails, calls }
}

describe("ResendEmailSender", () => {
  it("sends plain text from the configured sender", async () => {
    const { emails, calls } = emailsAnswering(null)

    await new ResendEmailSender(emails, FROM).send(EMAIL)

    expect(calls).toEqual([{ from: FROM, ...EMAIL }])
  })

  it("fails when Resend refuses, without echoing the content or the address", async () => {
    const { emails } = emailsAnswering({
      name: "validation_error",
      message: "Invalid `to` field: thiago@example.com",
    })

    const sending = new ResendEmailSender(emails, FROM).send(EMAIL)

    await expect(sending).rejects.toThrow(/validation_error/)
    await expect(sending).rejects.not.toThrow(/482913|thiago@example\.com/)
  })
})
