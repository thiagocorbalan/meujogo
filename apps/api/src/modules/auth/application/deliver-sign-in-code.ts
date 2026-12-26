import { EmailAddress } from "../domain/email-address.js"
import type { SignInCodeMailer } from "./ports/sign-in-code-mailer.js"

export interface SignInCodeRequest {
  email: string
  code: string
}

export class DeliverSignInCode {
  constructor(private readonly mailer: SignInCodeMailer) {}

  async execute({ email, code }: SignInCodeRequest): Promise<void> {
    await this.mailer.send(EmailAddress.parse(email), code)
  }
}
