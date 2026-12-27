import type { Email, EmailSender } from "../../../kernel/email-sender.js"

export interface LineLogger {
  log(line: string): void
}

/** For development only: it writes the address and the content. */
export class LogEmailSender implements EmailSender {
  constructor(private readonly logger: LineLogger) {}

  async send({ to, subject, text }: Email): Promise<void> {
    this.logger.log(`Email to ${to}: ${subject}\n${text}`)
  }
}
