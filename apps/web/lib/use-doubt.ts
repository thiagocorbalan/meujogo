import { useState } from "react"
import { AccountNotConfirmedError } from "./account-errors"
import { isSessionOver, mayHaveBeenWritten } from "./api-client"

/** Whether a try got no answer: until the API says something about another one, what is saved may be from it. */
export function useDoubt() {
  const [isInDoubt, setIsInDoubt] = useState(false)
  return {
    isInDoubt,
    /** What came out of each try. Without an error, it worked. */
    noteTry(error: Error | null) {
      // Who asks was refused, and not what was asked.
      if (error instanceof AccountNotConfirmedError || isSessionOver(error)) return
      setIsInDoubt(error !== null && mayHaveBeenWritten(error))
    },
  }
}
