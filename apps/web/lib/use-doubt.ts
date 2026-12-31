import { useState } from "react"
import { ApiError, mayHaveBeenWritten } from "./api-client"

/** Refused for who asks, or for how often, and not for what was asked. */
const UNREAD_STATUSES: readonly number[] = [401, 403, 429]

/** Whether a try got no answer: until the API says something about another one, what is saved may be from it. */
export function useDoubt() {
  const [isInDoubt, setIsInDoubt] = useState(false)
  return {
    isInDoubt,
    /** What came out of each try. Without an error, it worked. */
    noteTry(error: Error | null) {
      if (error && mayHaveBeenWritten(error)) setIsInDoubt(true)
      else if (!error || wasRead(error)) setIsInDoubt(false)
    },
  }
}

/** Whether the API compared what was asked with what is saved. */
export function wasRead(error: Error): boolean {
  return error instanceof ApiError && error.status < 500 && !UNREAD_STATUSES.includes(error.status)
}
