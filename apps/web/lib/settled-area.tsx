import type { ComponentProps } from "react"
import { useIsSettled } from "./use-settled"

type SettledAreaProps = Omit<ComponentProps<"div">, "onClickCapture" | "content"> & {
  /** Names what is on the screen: another one starts the wait over. */
  content?: string
  onlyAfterChange?: boolean
}

/**
 * For what shows up under the finger that just tapped something else: for an instant, a tap in it leads nowhere and
 * saves nothing. The keyboard is not held, because it acts on what has the focus.
 */
export function SettledArea({ content, onlyAfterChange, ...props }: SettledAreaProps) {
  const isSettled = useIsSettled(content, { onlyAfterChange })
  return (
    <div
      {...props}
      onClickCapture={(event) => {
        const isFromKeyboard = event.detail === 0
        if (isFromKeyboard || isSettled()) return
        event.preventDefault()
        event.stopPropagation()
      }}
    />
  )
}
