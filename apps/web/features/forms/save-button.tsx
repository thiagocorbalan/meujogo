import type { ComponentProps } from "react"
import { Button } from "@meujogo/ui/components/ui/button"
import { Spinner } from "@meujogo/ui/components/ui/spinner"

type SaveButtonProps = ComponentProps<typeof Button> & { isSaving: boolean }

/** Keeps its name and the keyboard focus while the request is on its way. */
export function SaveButton({ isSaving, disabled, children, ...props }: SaveButtonProps) {
  return (
    <Button
      disabled={disabled || isSaving}
      focusableWhenDisabled={isSaving}
      aria-busy={isSaving || undefined}
      {...props}
    >
      {isSaving ? <Spinner aria-hidden="true" role={undefined} aria-label={undefined} /> : null}
      {children}
    </Button>
  )
}
