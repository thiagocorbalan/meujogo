import { ApiError, codeOf, mayHaveBeenWritten } from "./api-client"

const BUSY_CODES: readonly unknown[] = ["session_busy", "seasons_busy"]

/** The API gave up before it changed anything. */
export function wasBusy(error: Error): boolean {
  return BUSY_CODES.includes(codeOf(error))
}

/**
 * Whether the session, or the season, can be closed in spite of the error. The API saves before it puts the answer
 * together, so its own failure proves nothing, except when it is that it was busy.
 */
export function mayHaveClosed(error: Error): boolean {
  if (mayHaveBeenWritten(error)) return true
  return error instanceof ApiError && error.status >= 500 && !wasBusy(error)
}
