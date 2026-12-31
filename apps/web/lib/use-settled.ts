import { useState } from "react"
import { deviceNow } from "./device-clock"
import { DOUBLE_TAP_MS } from "./double-tap"

/** Tells whether a tap can no longer be the second one of a double, given before `content` was on the screen. */
export function useIsSettled(content?: string): () => boolean {
  const [shown, setShown] = useState(() => ({ content, sinceMs: deviceNow() }))
  if (shown.content !== content) setShown({ content, sinceMs: deviceNow() })

  return () => deviceNow() - shown.sinceMs >= DOUBLE_TAP_MS
}

/**
 * What shows up under the finger that just tapped would take the second tap of a double one. The actions that go
 * through here are ignored for an instant after the component shows up, and after each change of `content`.
 */
export function useSettled(content?: string) {
  const isSettled = useIsSettled(content)

  return <Input extends unknown[]>(act: (...input: Input) => void) =>
    (...input: Input) => {
      if (isSettled()) act(...input)
    }
}
