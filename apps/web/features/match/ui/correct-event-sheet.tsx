import { useState } from "react"
import { isSameEvent } from "@meujogo/engines"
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
import { cn } from "@meujogo/ui/lib/utils"
import { codeOf } from "../../../lib/api-client"
import { deviceMoment } from "../../../lib/device-clock"
import { useSettled } from "../../../lib/use-settled"
import { SaveFailure } from "../../courts/save-failure"
import { BlockedReason } from "../../forms/blocked-reason"
import { GROWS_UPWARDS } from "../../forms/grows-upwards"
import { SaveButton } from "../../forms/save-button"
import { isStillThere } from "../application/event-change"
import { correctionOf, draftOf, type CorrectableEvent } from "../application/event-draft"
import type { ReceivedMatch } from "../application/match-gateway"
import { matchAt } from "../application/on-field"
import { EventSteps, GOAL_CHOICE, PENALTY_CHOICE, type EventStep } from "./event-steps"
import type { MatchPlace } from "./match-queries"
import { QuestionSheet } from "../../forms/question-sheet"
import { CHANGED_ELSEWHERE_TEXT, EARLIER_LANDED_TEXT, eventText, questionAbout } from "./match-texts"
import { useEventChange } from "./use-event-change"

export type EventSheetProps = {
  isOpen: boolean
  place: MatchPlace
  accountId: string
  /** As the server last gave it. */
  confirmed: ReceivedMatch
  assistsEnabled: boolean
  /** Why nothing can be sent for now. */
  blockedReason: string | undefined
  onClose: () => void
  /** What is filled in would be lost with the screen. */
  onHold: (isHeld: boolean) => void
}

type CorrectEventSheetProps = EventSheetProps & {
  /** As it was when the sheet opened. */
  event: CorrectableEvent
  /** Takes the focus when the event is gone. */
  timelineOf: () => HTMLElement | null
}

/** Mounted again for each event that it opens. */
export function CorrectEventSheet({ isOpen, event, timelineOf, assistsEnabled, blockedReason, onClose, onHold, ...props }: CorrectEventSheetProps) {
  const { confirmed: match } = props
  const [step, setStep] = useState<EventStep>("form")
  const [draft, setDraft] = useState(() => draftOf(event))
  const [isDeleting, setIsDeleting] = useState(false)
  const changing = useEventChange({
    ...props,
    onDone: () => {
      setIsDeleting(false)
      onClose()
    },
  })
  const { isPending, isDone } = changing
  const isGone = !isPending && !isDone && !isStillThere(match, event)
  // What this device did itself is not told as the work of another one.
  const goneText = codeOf(changing.error) === "earlier_landed" ? EARLIER_LANDED_TEXT : CHANGED_ELSEWHERE_TEXT
  const gone = isGone ? goneText : null
  const matchThen = matchAt(match, event.minuteS, deviceMoment())
  const correction = correctionOf(draft, { event, match: matchThen, assistsEnabled })
  const failureOf = (type: "correct" | "delete") => (changing.change?.type === type ? changing.error : null)

  return (
    <QuestionSheet
      isOpen={isOpen}
      step={step}
      onClose={() => (isPending ? undefined : onClose())}
      onHold={onHold}
      finalFocus={() => (match.events.some(({ id }) => id === event.id) ? null : timelineOf())}
    >
      <EventSteps
        title="Corrigir lance"
        description={eventText(match, event)}
        match={matchThen}
        assistsEnabled={assistsEnabled}
        choice={event.type === "missed_penalty" ? PENALTY_CHOICE : GOAL_CHOICE}
        step={step}
        onStep={setStep}
        draft={draft}
        onDraft={setDraft}
        isSaving={isPending}
      >
        <CorrectionActions
          failure={failureOf("correct")}
          gone={gone}
          blockedReason={blockedReason}
          isUnchanged={isSameEvent(event, correction)}
          isSaving={isPending}
          onSave={() => changing.submit({ type: "correct", event, correction })}
          onDelete={() => setIsDeleting(true)}
        />
      </EventSteps>
      <AlertDialog open={isDeleting} onOpenChange={(open) => (open || isPending ? undefined : setIsDeleting(false))}>
        <AlertDialogContent className={cn(GROWS_UPWARDS, "[--half:8rem] sm:[--half:6.25rem]")}>
          <DeleteQuestion
            title={questionAbout("Excluir", match, event)}
            failure={failureOf("delete")}
            gone={gone}
            blockedReason={blockedReason}
            isSaving={isPending}
            onConfirm={() => {
              // The question can still be tapped on its way out.
              if (isDeleting) changing.submit({ type: "delete", event })
            }}
          />
        </AlertDialogContent>
      </AlertDialog>
    </QuestionSheet>
  )
}

type ActionsState = {
  failure: Error | null
  /** Why the event of the sheet cannot be changed any more. */
  gone: string | null
  /** Why it cannot be changed for now. */
  blockedReason: string | undefined
  isSaving: boolean
}

type CorrectionActionsProps = ActionsState & { isUnchanged: boolean; onSave: () => void; onDelete: () => void }

function CorrectionActions({ failure, gone, blockedReason, isUnchanged, isSaving, onSave, onDelete }: CorrectionActionsProps) {
  const settled = useSettled(blockedReason)
  return (
    <BlockedReason reason={gone ? undefined : blockedReason} isInDialog>
      {(blockedById) => (
        <>
          <Failure failure={failure} gone={gone} />
          <SaveButton isSaving={isSaving} disabled={gone !== null || isUnchanged} blockedById={blockedById} onClick={settled(onSave)}>
            Salvar
          </SaveButton>
          <SaveButton
            variant="destructive"
            isSaving={false}
            disabled={gone !== null || isSaving}
            blockedById={blockedById}
            onClick={settled(onDelete)}
          >
            Excluir lance
          </SaveButton>
        </>
      )}
    </BlockedReason>
  )
}

type DeleteQuestionProps = ActionsState & { title: string; onConfirm: () => void }

function DeleteQuestion({ title, failure, gone, blockedReason, isSaving, onConfirm }: DeleteQuestionProps) {
  const settled = useSettled(blockedReason)
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>O placar e as estatísticas são recalculados.</AlertDialogDescription>
      </AlertDialogHeader>
      <BlockedReason reason={gone ? undefined : blockedReason} isInDialog className="text-center sm:text-left">
        {(blockedById) => (
          <>
            <Failure failure={failure} gone={gone} />
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isSaving}>Cancelar</AlertDialogCancel>
              <SaveButton
                variant="destructive"
                isSaving={isSaving}
                disabled={gone !== null}
                blockedById={blockedById}
                onClick={settled(onConfirm)}
              >
                Excluir lance
              </SaveButton>
            </AlertDialogFooter>
          </>
        )}
      </BlockedReason>
    </>
  )
}

function Failure({ failure, gone }: Pick<ActionsState, "failure" | "gone">) {
  if (gone) return <ErrorMessage>{gone}</ErrorMessage>
  return failure ? <SaveFailure error={failure} /> : null
}
