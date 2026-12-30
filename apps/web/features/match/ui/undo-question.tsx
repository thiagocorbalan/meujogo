import { useState } from "react"
import type { MatchEvent } from "@meujogo/shared"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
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
import { useSettled } from "../../../lib/use-settled"
import { scoreWithout } from "../application/build-match-view"
import type { ReceivedMatch } from "../application/match-gateway"
import { REFUSAL_TEXTS } from "./match-errors"
import { questionAbout } from "./match-texts"

type UndoQuestionProps = {
  match: ReceivedMatch
  /** The one that the person saw when asking. Without one, the question is closed. */
  event: MatchEvent | null
  /** Closes the question too. */
  onConfirm: (event: MatchEvent) => void
  onClose: () => void
}

export function UndoQuestion({ match, event, onConfirm, onClose }: UndoQuestionProps) {
  const settled = useSettled(event?.id)
  const isUndoable = event !== null && event.id === match.undoableEventId
  const [shown, setShown] = useState({ title: "", outcome: "" })
  // Stays on the way out, and when the event is gone.
  const asked = isUndoable ? { title: questionAbout("Desfazer", match, event), outcome: outcomeOf(match, event) } : shown
  if (asked.title !== shown.title || asked.outcome !== shown.outcome) setShown(asked)
  const isGone = event !== null && !isUndoable

  return (
    <AlertDialog open={event !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{asked.title}</AlertDialogTitle>
          {isGone ? (
            <ErrorMessage>{REFUSAL_TEXTS.not_last_event}</ErrorMessage>
          ) : (
            <AlertDialogDescription>{asked.outcome}</AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <Button
            disabled={isGone}
            focusableWhenDisabled
            onClick={settled(() => {
              if (event && isUndoable) onConfirm(event)
            })}
          >
            Desfazer
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function outcomeOf(match: ReceivedMatch, event: MatchEvent): string {
  const { a, b } = scoreWithout(match, event.id)
  const hasChanged = a !== match.score.a || b !== match.score.b
  return `O placar ${hasChanged ? "volta para" : "continua"} ${String(a)} × ${String(b)}.`
}
