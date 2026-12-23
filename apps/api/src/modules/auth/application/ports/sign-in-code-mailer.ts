import type { EmailAddress } from "../../domain/email-address.js"

export const SIGN_IN_CODE_MAILER = Symbol("SignInCodeMailer")

export interface SignInCodeMailer {
  send(to: EmailAddress, code: string): Promise<void>
}
