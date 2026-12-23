import type { Resend } from "resend"
import type { SignInCodeMailer } from "../application/ports/sign-in-code-mailer.js"
import type { EmailAddress } from "../domain/email-address.js"
import { SIGN_IN_CODE_TTL_MINUTES } from "../domain/sign-in-code.js"

export type EmailSender = Pick<Resend["emails"], "send">

export class ResendSignInCodeMailer implements SignInCodeMailer {
  constructor(
    private readonly emails: EmailSender,
    private readonly from: string
  ) {}

  async send(to: EmailAddress, code: string): Promise<void> {
    const { error } = await this.emails.send({
      from: this.from,
      to: to.value,
      subject: `${code} é o seu código de acesso ao Meu Jogo`,
      text: signInCodeText(code),
    })
    if (error) {
      throw new Error(`Resend refused the sign-in code email (${error.name})`)
    }
  }
}

function signInCodeText(code: string): string {
  return [
    `Seu código de acesso ao Meu Jogo é ${code}.`,
    `Ele vale por ${SIGN_IN_CODE_TTL_MINUTES} minutos.`,
    "Se você não pediu este código, ignore este e-mail.",
  ].join("\n\n")
}
