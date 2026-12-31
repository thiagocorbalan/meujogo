import { useState, type ComponentProps } from "react"
import { deviceNow } from "./device-clock"
import { DOUBLE_TAP_MS } from "./double-tap"

type SettledAreaProps = Omit<ComponentProps<"div">, "onClickCapture">

/**
 * For a screen that shows up under the finger that just tapped to leave another one: for an instant, a tap in it leads
 * nowhere and saves nothing. The keyboard is not held, because it acts on what has the focus.
 */
export function SettledArea(props: SettledAreaProps) {
  const [sinceMs] = useState(deviceNow)
  return (
    <div
      {...props}
      onClickCapture={(event) => {
        const isFromKeyboard = event.detail === 0
        if (isFromKeyboard || deviceNow() - sinceMs >= DOUBLE_TAP_MS) return
        event.preventDefault()
        event.stopPropagation()
      }}
    />
  )
}
