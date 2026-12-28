import { createTransport, type SMTPTransportOptions } from "nodemailer"
import type { Email, EmailSender } from "../../../kernel/email-sender.js"

const TIMEOUT_MS = 5_000

export interface SmtpTransport {
  sendMail(message: Email & { readonly from: string }): Promise<{
    readonly rejected: readonly string[]
  }>
}

/** For a local server: no TLS and no credentials. */
export function createLocalSmtpTransport(
  host: string,
  port: number
): SmtpTransport {
  const options: SMTPTransportOptions = {
    host,
    port,
    secure: false,
    ignoreTLS: true,
    dnsTimeout: TIMEOUT_MS,
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  }
  return createTransport(options)
}

export class SmtpEmailSender implements EmailSender {
  constructor(
    private readonly transport: SmtpTransport,
    private readonly from: string
  ) {}

  async send({ to, subject, text }: Email): Promise<void> {
    const failure = await this.transport
      .sendMail({ from: this.from, to, subject, text })
      .then(
        ({ rejected }) => (rejected.length > 0 ? "EENVELOPE" : null),
        codeOf
      )
    // The error of the library may repeat the address, so only its code goes on.
    if (failure) throw new Error(`SMTP refused the email (${failure})`)
  }
}

function codeOf(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === "string" ? code : "unknown"
}
