export type PendingCode = { email: string; requestedAt: number }

const STORAGE_KEY = "meujogo:pending-code"
const RESEND_WAIT_SECONDS = 60

export function savePendingCode(pending: PendingCode): void {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pending))
}

export function readPendingCode(): PendingCode | null {
  const stored = sessionStorage.getItem(STORAGE_KEY)
  if (stored === null) return null
  try {
    const value: unknown = JSON.parse(stored)
    return isPendingCode(value) ? { email: value.email, requestedAt: value.requestedAt } : null
  } catch {
    return null
  }
}

export function clearPendingCode(): void {
  sessionStorage.removeItem(STORAGE_KEY)
}

/** Seconds left before another code can be asked for. */
export function resendWaitSeconds(requestedAt: number, now: number): number {
  const elapsed = Math.max(0, now - requestedAt)
  return Math.max(0, Math.ceil(RESEND_WAIT_SECONDS - elapsed / 1000))
}

function isPendingCode(value: unknown): value is PendingCode {
  if (typeof value !== "object" || value === null) return false
  const { email, requestedAt } = value as Partial<PendingCode>
  return typeof email === "string" && typeof requestedAt === "number"
}
