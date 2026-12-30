import { useState, type RefObject } from "react"
import type { Session } from "@meujogo/shared"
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
import { weekday } from "./game-clock"
import { isSavingSession, useCancelSession } from "./session-queries"
import { isUpcoming } from "./session-status"

type CancelSessionProps = {
  slug: string
  session: Session
  email: string
  /** What says that the game is canceled, once it is. */
  noticeRef: RefObject<HTMLElement | null>
}

export function CancelSession({ slug, session, email, noticeRef }: CancelSessionProps) {
  const queryClient = useQueryClient()
  const cancellation = useCancelSession(slug, session.id, email)
  const [isAsking, setIsAsking] = useState(false)
  const canCancel = isUpcoming(session.status)

  function ask() {
    cancellation.reset()
    setIsAsking(true)
  }

  /** The button that asked is gone, and what changed is at the top of the page. */
  function showOutcome() {
    if (!isAsking) return
    setIsAsking(false)
    window.scrollTo(0, 0)
    const target = noticeRef.current ?? document.querySelector("h1")
    target?.focus({ preventScroll: true })
  }

  function confirm() {
    if (isSavingSession(queryClient, slug)) return
    cancellation.mutate(undefined, {
      onError: (error) => {
        // The new status closes the question, and the reason would go with it.
        if (codeOf(error) === "session_already_started") toast.error(errorText(error))
      },
    })
  }

  return (
    <>
      {canCancel ? (
        <div className="flex flex-col border-t border-line pt-6">
          <Button variant="destructive" onClick={ask}>
            Cancelar o jogo
          </Button>
        </div>
      ) : null}
      <AlertDialog
        open={isAsking && canCancel}
        onOpenChange={(open) => (open || cancellation.isPending ? undefined : setIsAsking(false))}
        // Before it is closed, the page cannot scroll.
        onOpenChangeComplete={(open) => (open || canCancel ? undefined : showOutcome())}
      >
        <AlertDialogContent finalFocus={() => canCancel}>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar o jogo de {weekday(session.startsAt)}?</AlertDialogTitle>
            <AlertDialogDescription>O jogo sai da agenda. Ninguém perde nada.</AlertDialogDescription>
          </AlertDialogHeader>
          {cancellation.error ? <SaveFailure error={cancellation.error} /> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancellation.isPending}>Voltar</AlertDialogCancel>
            <SaveButton variant="destructive" isSaving={cancellation.isPending} onClick={confirm}>
              Cancelar o jogo
            </SaveButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
