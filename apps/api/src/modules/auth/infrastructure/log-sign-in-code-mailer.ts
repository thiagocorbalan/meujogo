import type { SignInCodeMailer } from "../application/ports/sign-in-code-mailer.js"
import type { EmailAddress } from "../domain/email-address.js"

export interface LineLogger {
  log(line: string): void
}

export class LogSignInCodeMailer implements SignInCodeMailer {
  constructor(private readonly logger: LineLogger) {}

  async send(to: EmailAddress, code: string): Promise<void> {
    this.logger.log(`Sign-in code for ${to.value}: ${code}`)
  }
}
