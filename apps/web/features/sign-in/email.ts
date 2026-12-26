const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The trimmed address, or null when it does not look like an e-mail. */
export function parseEmail(value: string): string | null {
  const email = value.trim()
  return EMAIL_PATTERN.test(email) ? email : null
}
