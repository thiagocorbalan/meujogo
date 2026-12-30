import { useState } from "react"
import { deviceNow } from "../../../lib/device-clock"

/** Longer than the time between the taps of a double one. */
const SETTLING_MS = 500

/**
 * What shows up under the finger that just tapped would take the second tap of a double one. The actions that go
 * through here are ignored for an instant after the component shows up, and after each change of `content`.
 */
export function useSettled(content?: string) {
  const [shown, setShown] = useState(() => ({ content, sinceMs: deviceNow() }))
  if (shown.content !== content) setShown({ content, sinceMs: deviceNow() })

  return <Input extends unknown[]>(act: (...input: Input) => void) =>
    (...input: Input) => {
      if (deviceNow() - shown.sinceMs >= SETTLING_MS) act(...input)
    }
}
