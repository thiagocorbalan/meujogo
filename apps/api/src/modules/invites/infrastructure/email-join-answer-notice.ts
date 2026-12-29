import type { Email, EmailSender } from "../../../kernel/email-sender.js"
import type {
  AnsweredPerson,
  JoinAnswerNotice,
} from "../application/ports/join-answer-notice.js"

export interface WarningLog {
  warn(message: string): void
}

export class EmailJoinAnswerNotice implements JoinAnswerNotice {
  constructor(
    private readonly emails: EmailSender,
    private readonly log: WarningLog,
    private readonly webOrigin: string
  ) {}

  approved({ email, group }: AnsweredPerson): void {
    const address = new URL(`/g/${group.slug}`, this.webOrigin).href
    this.deliver({
      to: email,
      subject: `Você entrou no grupo ${group.name}`,
      text: paragraphs(
        `O organizador aprovou sua entrada no grupo ${group.name}.`,
        `Abra o grupo: ${address}`
      ),
    })
  }

  declined({ email, group }: AnsweredPerson): void {
    this.deliver({
      to: email,
      subject: `Seu pedido para entrar no grupo ${group.name}`,
      text: paragraphs(
        `O organizador não aprovou sua entrada no grupo ${group.name}.`,
        "Fala com quem organiza no grupo do WhatsApp."
      ),
    })
  }

  private deliver(email: Email): void {
    this.emails.send(email).catch((error: unknown) => {
      // Not the message: the one of a library may carry the address.
      const reason = error instanceof Error ? error.name : "unknown"
      this.log.warn(`Join answer email was not sent (${reason})`)
    })
  }
}

function paragraphs(...lines: string[]): string {
  return lines.join("\n\n")
}
