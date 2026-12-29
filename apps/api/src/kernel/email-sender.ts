export const EMAIL_SENDER = Symbol("EmailSender")

export interface Email {
  readonly to: string
  readonly subject: string
  /** Plain text. */
  readonly text: string
}

export interface EmailSender {
  /** The error of a failed one never carries the address or the content. */
  send(email: Email): Promise<void>
}
