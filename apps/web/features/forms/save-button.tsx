import type { ComponentProps } from "react"
import { Button } from "@meujogo/ui/components/ui/button"
import { Spinner } from "@meujogo/ui/components/ui/spinner"
import { cn } from "@meujogo/ui/lib/utils"

type SaveButtonProps = ComponentProps<typeof Button> & {
  isSaving: boolean
  /** Of the text on the screen that says why it is off for now. */
  blockedById?: string | undefined
}

/** Keeps its name and the keyboard focus while the request is on its way, or while something else blocks it. */
export function SaveButton({ isSaving, blockedById, disabled, className, children, ...props }: SaveButtonProps) {
  const isBlocked = blockedById !== undefined
  return (
    <Button
      disabled={disabled || isSaving || isBlocked}
      focusableWhenDisabled={isSaving || isBlocked}
      aria-busy={isSaving || undefined}
      aria-describedby={blockedById}
      className={cn(isBlocked && "aria-disabled:opacity-45", className)}
      {...props}
    >
      {isSaving ? <Spinner aria-hidden="true" role={undefined} aria-label={undefined} /> : null}
      {children}
    </Button>
  )
}
