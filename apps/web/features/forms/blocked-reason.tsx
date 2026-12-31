import { useId, type ReactNode } from "react"
import { cn } from "@meujogo/ui/lib/utils"

type BlockedReasonProps = {
  /** Without one, nothing is blocked. */
  reason: string | undefined
  /** Written over the buttons, because the dialog grows upwards, and read out when it comes. Otherwise, under them. */
  isInDialog?: boolean
  className?: string
  /** What it blocks, with the id of the text while there is one. */
  children: (blockedById: string | undefined) => ReactNode
}

/** Why some buttons are off for now, next to them. */
export function BlockedReason({ reason, isInDialog = false, className, children }: BlockedReasonProps) {
  const id = useId()
  const blockedById = reason && id
  const textClass = cn("text-sm text-muted-foreground", className)
  if (isInDialog) {
    return (
      <>
        {/* Here before the text, or a screen reader would not read out one that comes late. */}
        <p id={id} role="status" className={cn(textClass, "empty:sr-only")}>
          {reason}
        </p>
        {children(blockedById)}
      </>
    )
  }
  return (
    <>
      {children(blockedById)}
      {reason ? (
        <p id={id} className={textClass}>
          {reason}
        </p>
      ) : null}
    </>
  )
}
