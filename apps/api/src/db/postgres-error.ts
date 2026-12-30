const FOREIGN_KEY_VIOLATION = "23503"
const UNIQUE_VIOLATION = "23505"
const DEADLOCK_DETECTED = "40P01"
const LOCK_NOT_AVAILABLE = "55P03"

/** Of any key, or only of the one with the name. */
export function isForeignKeyViolation(error: unknown, key?: string): boolean {
  return violates(error, FOREIGN_KEY_VIOLATION, key)
}

/** Of any key, or only of the one with the name. */
export function isUniqueViolation(error: unknown, key?: string): boolean {
  return violates(error, UNIQUE_VIOLATION, key)
}

export function isLockTimeout(error: unknown): boolean {
  return hasPostgresCode(error, LOCK_NOT_AVAILABLE)
}

export function isDeadlock(error: unknown): boolean {
  return hasPostgresCode(error, DEADLOCK_DETECTED)
}

function violates(error: unknown, code: string, key?: string): boolean {
  return (
    hasPostgresCode(error, code) &&
    (key === undefined || constraintOf(error) === key)
  )
}

function hasPostgresCode(error: unknown, code: string): boolean {
  const cause = driverErrorOf(error)
  return cause !== null && "code" in cause && cause.code === code
}

function constraintOf(error: unknown): unknown {
  const cause = driverErrorOf(error)
  return cause && "constraint" in cause ? cause.constraint : undefined
}

// Drizzle wraps the driver error, which carries the code, as the cause.
function driverErrorOf(error: unknown): Error | null {
  const cause = error instanceof Error ? error.cause : undefined
  return cause instanceof Error ? cause : null
}
