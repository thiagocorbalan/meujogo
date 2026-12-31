import { ApiError, mayHaveBeenWritten } from "../../lib/api-client"

/**
 * Whether the session can be closed in spite of the error. The API saves before it puts the answer together, so its own
 * failure proves nothing, except when it is that the session was busy.
 */
export function mayHaveClosed(error: Error): boolean {
  if (mayHaveBeenWritten(error)) return true
  return error instanceof ApiError && error.status >= 500 && error.code !== "session_busy"
}
