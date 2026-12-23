import { InvalidEmailAddressError } from "./auth-errors.js"

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export class EmailAddress {
  private constructor(readonly value: string) {}

  static parse(raw: string): EmailAddress {
    const normalized = raw.trim().toLowerCase()
    if (!EMAIL_PATTERN.test(normalized)) {
      throw new InvalidEmailAddressError()
    }
    return new EmailAddress(normalized)
  }

  equals(other: EmailAddress): boolean {
    return this.value === other.value
  }
}
