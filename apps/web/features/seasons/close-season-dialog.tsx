import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { cn } from "@meujogo/ui/lib/utils"
import { AccountNotConfirmedError } from "../../lib/account-errors"
import { useSettled } from "../../lib/use-settled"
import { SaveFailure } from "../courts/save-failure"
import { BlockedReason } from "../forms/blocked-reason"
import { GROWS_UPWARDS } from "../forms/grows-upwards"
import { SaveButton } from "../forms/save-button"
import { isSeasonBusy, mayHaveClosed } from "./season-queries"
import { movingSessionsText, seasonInText } from "./season-texts"

type QuestionProps = {
  seasonName: string
  nextName: string
  movingSessions: number
  blockedReason: string | undefined
  isClosing: boolean
  error: Error | null
  isInDoubt: boolean
  onConfirm: () => void
}

type CloseSeasonDialogProps = QuestionProps & {
  isOpen: boolean
  onDismiss: () => void
  /** What takes the focus on the way out, when it is not the button that asked. */
  finalFocus: () => HTMLElement | null
}

export function CloseSeasonDialog({ isOpen, onDismiss, finalFocus, ...question }: CloseSeasonDialogProps) {
  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => (open || question.isClosing ? undefined : onDismiss())}>
      <AlertDialogContent
        finalFocus={() => finalFocus() ?? true}
        className={cn(GROWS_UPWARDS, "[--half:10rem] sm:[--half:8.5rem]")}
      >
        <Question {...question} />
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Mounted with each opening, when its button shows up under the finger that asked. */
function Question({
  seasonName,
  nextName,
  movingSessions,
  blockedReason,
  isClosing,
  error,
  isInDoubt,
  onConfirm,
}: QuestionProps) {
  const settled = useSettled(blockedReason)
  const moving = movingSessionsText(movingSessions)

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle className="wrap-anywhere">Encerrar a {seasonInText(seasonName)}?</AlertDialogTitle>
        <AlertDialogDescription className="wrap-anywhere">
          O ranking zera e a {nextName} começa. O ELO continua.{moving ? ` ${moving}` : ""}{" "}
          <strong className="font-semibold text-foreground">Não dá para voltar atrás.</strong>
        </AlertDialogDescription>
      </AlertDialogHeader>
      <BlockedReason reason={blockedReason} isInDialog>
        {(blockedById) => (
          <>
            {error ? <ClosingFailure error={error} isInDoubt={isInDoubt} /> : null}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isClosing}>Voltar</AlertDialogCancel>
              <SaveButton isSaving={isClosing} blockedById={blockedById} onClick={settled(onConfirm)}>
                {error ? "Tentar de novo" : "Encerrar"}
              </SaveButton>
            </AlertDialogFooter>
          </>
        )}
      </BlockedReason>
    </>
  )
}

function ClosingFailure({ error, isInDoubt }: { error: Error; isInDoubt: boolean }) {
  const wasNotSent = error instanceof AccountNotConfirmedError
  // Neither tells anything about the try before it.
  const isDoubtLeft = isInDoubt && (wasNotSent || isSeasonBusy(error))
  if (mayHaveClosed(error) || isDoubtLeft) {
    return (
      <ErrorMessage>
        Não deu para confirmar. A temporada pode já ter sido encerrada. Tentar de novo não encerra duas vezes.
      </ErrorMessage>
    )
  }
  return <SaveFailure error={error} context={wasNotSent ? "A temporada não foi encerrada." : undefined} />
}
