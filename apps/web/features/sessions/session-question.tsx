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
import { cn } from "@meujogo/ui/lib/utils"
import { useQueryClient } from "@tanstack/react-query"
import { codeOf, errorText } from "../../lib/api-client"
import { useSettled } from "../../lib/use-settled"
import { SaveFailure } from "../courts/save-failure"
import { BlockedReason } from "../forms/blocked-reason"
import { GROWS_UPWARDS, QUESTION_HALF, STACKED_QUESTION_HALF } from "../forms/grows-upwards"
import { SaveButton } from "../forms/save-button"
import { isSavingSession, type SessionChange } from "./session-queries"

type SessionQuestionProps = {
  slug: string
  /** What the button that asks says. */
  label: string
  title: string
  description?: string
  confirmLabel: string
  dismissLabel: string
  variant: ComponentProps<typeof Button>["variant"]
  confirmVariant?: ComponentProps<typeof Button>["variant"]
  /** One button under the other at any width, for labels that do not fit side by side. */
  isStacked?: boolean
  change: SessionChange
  /** Whether the session can still change this way: once it cannot, the question goes away. */
  isAvailable: boolean
  /** Why it cannot be asked, nor confirmed, for now. Written under the button and in the question. */
  blockedReason?: string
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
  isStacked = false,
  change,
  isAvailable,
  blockedReason,
  goneCode,
  outcomeRef,
}: SessionQuestionProps) {
  const queryClient = useQueryClient()
  const [isAsking, setIsAsking] = useState(false)
  // The buttons are back on their own, under a finger that may have been after something else.
  const settled = useSettled(blockedReason, { onlyAfterChange: true })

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
        <div className="flex flex-col items-center gap-1 *:data-[slot=button]:w-full">
          <BlockedReason reason={blockedReason}>
            {(blockedById) => (
              <SaveButton variant={variant} isSaving={false} blockedById={blockedById} onClick={settled(ask)}>
                {label}
              </SaveButton>
            )}
          </BlockedReason>
        </div>
      ) : null}
      <AlertDialog
        open={isAsking && isAvailable}
        onOpenChange={(open) => (open || change.isPending ? undefined : setIsAsking(false))}
        // Before it is closed, the page cannot scroll.
        onOpenChangeComplete={(open) => (open || isAvailable ? undefined : showOutcome())}
      >
        <AlertDialogContent finalFocus={() => isAvailable} className={cn(GROWS_UPWARDS, isStacked ? STACKED_QUESTION_HALF : QUESTION_HALF)}>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
          </AlertDialogHeader>
          <BlockedReason reason={blockedReason} isInDialog className="text-center sm:text-left">
            {(blockedById) => (
              <>
                {change.error ? <SaveFailure error={change.error} /> : null}
                <AlertDialogFooter className={cn(isStacked && "sm:flex-col-reverse")}>
                  <AlertDialogCancel disabled={change.isPending}>{dismissLabel}</AlertDialogCancel>
                  <SaveButton variant={confirmVariant} isSaving={change.isPending} blockedById={blockedById} onClick={settled(confirm)}>
                    {confirmLabel}
                  </SaveButton>
                </AlertDialogFooter>
              </>
            )}
          </BlockedReason>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
