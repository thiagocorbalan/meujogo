import type { EmailSender } from "../../../kernel/email-sender.js"
import type { SignInCodeMailer } from "../application/ports/sign-in-code-mailer.js"
import type { EmailAddress } from "../domain/email-address.js"
import { SIGN_IN_CODE_TTL_MINUTES } from "../domain/sign-in-code.js"

export class EmailSignInCodeMailer implements SignInCodeMailer {
  constructor(private readonly emails: EmailSender) {}

  async send(to: EmailAddress, code: string): Promise<void> {
    await this.emails.send({
      to: to.value,
      subject: `${code} é o seu código de acesso ao Meu Jogo`,
      text: signInCodeText(code),
    })
  }
}

function signInCodeText(code: string): string {
  return [
    `Seu código de acesso ao Meu Jogo é ${code}.`,
    `Ele vale por ${SIGN_IN_CODE_TTL_MINUTES} minutos.`,
    "Se você não pediu este código, ignore este e-mail.",
  ].join("\n\n")
}
