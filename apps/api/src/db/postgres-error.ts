const FOREIGN_KEY_VIOLATION = "23503"
const UNIQUE_VIOLATION = "23505"
const DEADLOCK_DETECTED = "40P01"
const LOCK_NOT_AVAILABLE = "55P03"

export function isForeignKeyViolation(error: unknown): boolean {
  return hasPostgresCode(error, FOREIGN_KEY_VIOLATION)
}

export function isUniqueViolation(error: unknown): boolean {
  return hasPostgresCode(error, UNIQUE_VIOLATION)
}

export function isLockTimeout(error: unknown): boolean {
  return hasPostgresCode(error, LOCK_NOT_AVAILABLE)
}

export function isDeadlock(error: unknown): boolean {
  return hasPostgresCode(error, DEADLOCK_DETECTED)
}

// Drizzle wraps the driver error, which carries the code, as the cause.
function hasPostgresCode(error: unknown, code: string): boolean {
  const cause = error instanceof Error ? error.cause : undefined
  return cause instanceof Error && "code" in cause && cause.code === code
}
