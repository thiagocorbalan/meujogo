import { useState } from "react"
import { deviceNow } from "../../../lib/device-clock"
import { DOUBLE_TAP_MS } from "../application/create-match-commands"

/**
 * What shows up under the finger that just tapped would take the second tap of a double one. The actions that go
 * through here are ignored for an instant after the component shows up, and after each change of `content`.
 */
export function useSettled(content?: string) {
  const [shown, setShown] = useState(() => ({ content, sinceMs: deviceNow() }))
  if (shown.content !== content) setShown({ content, sinceMs: deviceNow() })

  return <Input extends unknown[]>(act: (...input: Input) => void) =>
    (...input: Input) => {
      if (deviceNow() - shown.sinceMs >= DOUBLE_TAP_MS) act(...input)
    }
}
