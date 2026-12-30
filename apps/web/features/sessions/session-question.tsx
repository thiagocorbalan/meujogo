import { useState, type ComponentProps, type RefObject } from "react"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { Button } from "@meujogo/ui/components/ui/button"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { codeOf, errorText } from "../../lib/api-client"
import { SaveFailure } from "../courts/save-failure"
import { SaveButton } from "../forms/save-button"
import { isSavingSession, type SessionChange } from "./session-queries"

type SessionQuestionProps = {
  slug: string
  /** What the button that asks says. */
  label: string
  title: string
  description: string
  confirmLabel: string
  dismissLabel: string
  variant: ComponentProps<typeof Button>["variant"]
  confirmVariant?: ComponentProps<typeof Button>["variant"]
  className?: string
  change: SessionChange
  /** Whether the session can still change this way: once it cannot, the question goes away. */
  isAvailable: boolean
  /** The refusal that says that the game moved on, on another device. */
  goneCode: string
  /** What takes the focus once the session changed; without it, the title. */
  outcomeRef?: RefObject<HTMLElement | null>
}

/** A button that changes the whole session, after a confirmation. */
export function SessionQuestion({
  slug,
  label,
  title,
  description,
  confirmLabel,
  dismissLabel,
  variant,
  confirmVariant,
  className,
  change,
  isAvailable,
  goneCode,
  outcomeRef,
}: SessionQuestionProps) {
  const queryClient = useQueryClient()
  const [isAsking, setIsAsking] = useState(false)

  function ask() {
    change.reset()
    setIsAsking(true)
  }

  /** The button that asked is gone, and what changed is at the top of the page. */
  function showOutcome() {
    if (!isAsking) return
    setIsAsking(false)
    window.scrollTo(0, 0)
    const target = outcomeRef?.current ?? document.querySelector("h1")
    target?.focus({ preventScroll: true })
  }

  function confirm() {
    if (isSavingSession(queryClient, slug)) return
    change.mutate(undefined, {
      onError: (error) => {
        // The new status closes the question, and the reason would go with it.
        if (codeOf(error) === goneCode) toast.error(errorText(error))
      },
    })
  }

  return (
    <>
      {isAvailable ? (
        <Button variant={variant} className={className} onClick={ask}>
          {label}
        </Button>
      ) : null}
      <AlertDialog
        open={isAsking && isAvailable}
        onOpenChange={(open) => (open || change.isPending ? undefined : setIsAsking(false))}
        // Before it is closed, the page cannot scroll.
        onOpenChangeComplete={(open) => (open || isAvailable ? undefined : showOutcome())}
      >
        <AlertDialogContent finalFocus={() => isAvailable}>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          {change.error ? <SaveFailure error={change.error} /> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={change.isPending}>{dismissLabel}</AlertDialogCancel>
            <SaveButton variant={confirmVariant} isSaving={change.isPending} onClick={confirm}>
              {confirmLabel}
            </SaveButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
