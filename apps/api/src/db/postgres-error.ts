const FOREIGN_KEY_VIOLATION = "23503"

export function isForeignKeyViolation(error: unknown): boolean {
  return hasPostgresCode(error, FOREIGN_KEY_VIOLATION)
}

// Drizzle wraps the driver error, which carries the code, as the cause.
function hasPostgresCode(error: unknown, code: string): boolean {
  const cause = error instanceof Error ? error.cause : undefined
  return cause instanceof Error && "code" in cause && cause.code === code
}
