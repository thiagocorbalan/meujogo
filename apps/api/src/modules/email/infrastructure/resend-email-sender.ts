import type { Resend } from "resend"
import type { Email, EmailSender } from "../../../kernel/email-sender.js"

export type ResendEmails = Pick<Resend["emails"], "send">

export class ResendEmailSender implements EmailSender {
  constructor(
    private readonly emails: ResendEmails,
    private readonly from: string
  ) {}

  async send({ to, subject, text }: Email): Promise<void> {
    const { error } = await this.emails.send({
      from: this.from,
      to,
      subject,
      text,
    })
    // The message of Resend may repeat the address.
    if (error) throw new Error(`Resend refused the email (${error.name})`)
  }
}
