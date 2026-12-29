import { describe, expect, it } from "vitest"
import type { Email } from "../../../kernel/email-sender.js"
import { EmailJoinAnswerNotice } from "./email-join-answer-notice.js"

const NINA = {
  email: "nina@example.com",
  group: { name: "Racha do Bolinha", slug: "racha" },
}

function noticeOver(send: (email: Email) => Promise<void>) {
  const warnings: string[] = []
  const notice = new EmailJoinAnswerNotice(
    { send },
    { warn: (message) => warnings.push(message) },
    "https://meujogo.app"
  )
  return { notice, warnings }
}

describe("EmailJoinAnswerNotice", () => {
  it("writes each answer in Portuguese, with the link only for who got in", () => {
    const sent: Email[] = []
    const { notice } = noticeOver(async (email) => void sent.push(email))

    notice.approved(NINA)
    notice.declined(NINA)

    expect(sent).toEqual([
      {
        to: "nina@example.com",
        subject: "Você entrou no grupo Racha do Bolinha",
        text:
          "O organizador aprovou sua entrada no grupo Racha do Bolinha.\n\n" +
          "Abra o grupo: https://meujogo.app/g/racha",
      },
      {
        to: "nina@example.com",
        subject: "Seu pedido para entrar no grupo Racha do Bolinha",
        text:
          "O organizador não aprovou sua entrada no grupo Racha do Bolinha.\n\n" +
          "Fala com quem organiza no grupo do WhatsApp.",
      },
    ])
  })

  it.each([
    [new TypeError("fetch to nina@example.com of Racha failed"), "TypeError"],
    ["nina@example.com", "unknown"],
  ])(
    "logs a failure without the address or the name",
    async (failure, reason) => {
      const { notice, warnings } = noticeOver(() => Promise.reject(failure))

      notice.approved(NINA)
      await new Promise((resolve) => setImmediate(resolve))

      expect(warnings).toEqual([`Join answer email was not sent (${reason})`])
    }
  )
})
