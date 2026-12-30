import { useRef, useState } from "react"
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

type CancelSessionProps = { slug: string; session: Session; email: string }

export function CancelSession({ slug, session, email }: CancelSessionProps) {
  const queryClient = useQueryClient()
  const cancellation = useCancelSession(slug, session.id, email)
  const [isAsking, setIsAsking] = useState(false)
  const isDone = useRef(false)

  function ask() {
    cancellation.reset()
    isDone.current = false
    setIsAsking(true)
  }

  function finish() {
    isDone.current = true
    setIsAsking(false)
  }

  function confirm() {
    if (isSavingSession(queryClient, slug)) return
    cancellation.mutate(undefined, {
      onSuccess: () => {
        finish()
        toast.success("Jogo cancelado.")
      },
      onError: (error) => {
        if (codeOf(error) !== "session_already_started") return
        finish()
        toast.error(errorText(error))
      },
    })
  }

  return (
    <>
      {isUpcoming(session.status) ? (
        <div className="flex flex-col border-t border-line pt-6">
          <Button variant="destructive" onClick={ask}>
            Cancelar o jogo
          </Button>
        </div>
      ) : null}
      <AlertDialog open={isAsking} onOpenChange={(open) => (open || cancellation.isPending ? undefined : setIsAsking(false))}>
        <AlertDialogContent
          // Once done, the button that opened it is gone.
          finalFocus={() => (isDone.current ? document.querySelector("h1") : true)}
        >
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
