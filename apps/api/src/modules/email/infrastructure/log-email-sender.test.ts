import { describe, expect, it } from "vitest"
import { LogEmailSender } from "./log-email-sender.js"

describe("LogEmailSender", () => {
  it("writes the address, the subject and the text to the log", async () => {
    const lines: string[] = []

    await new LogEmailSender({ log: (line) => lines.push(line) }).send({
      to: "thiago@example.com",
      subject: "482913 é o seu código",
      text: "Ele vale por 5 minutos.",
    })

    expect(lines).toEqual([
      "Email to thiago@example.com: 482913 é o seu código\nEle vale por 5 minutos.",
    ])
  })
})
