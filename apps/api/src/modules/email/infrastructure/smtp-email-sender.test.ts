import { describe, expect, it } from "vitest"
import { SmtpEmailSender, type SmtpTransport } from "./smtp-email-sender.js"

const FROM = "Meu Jogo <nao-responda@meujogo.localhost>"
const EMAIL = {
  to: "thiago@example.com",
  subject: "482913 é o seu código",
  text: "Seu código é 482913.",
}

function transportAnswering(answer: () => { rejected: string[] }) {
  const calls: unknown[] = []
  const transport: SmtpTransport = {
    async sendMail(message) {
      calls.push(message)
      return answer()
    },
  }
  return { transport, calls }
}

async function failureOf(answer: () => { rejected: string[] }) {
  const { transport } = transportAnswering(answer)
  return new SmtpEmailSender(transport, FROM).send(EMAIL).then(
    () => undefined,
    (error: unknown) => error as Error
  )
}

describe("SmtpEmailSender", () => {
  it("sends plain text from the configured sender", async () => {
    const { transport, calls } = transportAnswering(() => ({ rejected: [] }))

    await new SmtpEmailSender(transport, FROM).send(EMAIL)

    expect(calls).toEqual([{ from: FROM, ...EMAIL }])
  })

  it("fails with the code only, without the address, the content or the original error", async () => {
    const failure = await failureOf(() => {
      throw Object.assign(
        new Error("550 <thiago@example.com> refused: Seu código é 482913."),
        { code: "EENVELOPE", rejected: [EMAIL.to] }
      )
    })

    expect(failure?.message).toBe("SMTP refused the email (EENVELOPE)")
    expect(failure?.cause).toBeUndefined()
    expect(Object.keys(failure ?? {})).toEqual([])
  })

  it("fails without echoing an error that has no code", async () => {
    const failure = await failureOf(() => {
      throw new Error("thiago@example.com")
    })

    expect(failure?.message).toBe("SMTP refused the email (unknown)")
  })

  it("fails when the server rejects the recipient", async () => {
    const failure = await failureOf(() => ({ rejected: [EMAIL.to] }))

    expect(failure?.message).toBe("SMTP refused the email (EENVELOPE)")
  })
})
