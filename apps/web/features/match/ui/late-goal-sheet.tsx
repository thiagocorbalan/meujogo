import { useState } from "react"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { fieldErrorsOf } from "../../../lib/api-client"
import { deviceMoment } from "../../../lib/device-clock"
import { useSettled } from "../../../lib/use-settled"
import { SaveFailure } from "../../courts/save-failure"
import { BlockedReason } from "../../forms/blocked-reason"
import { SaveButton } from "../../forms/save-button"
import { lateGoalOf, minuteDigits, minuteSOf, type EventDraft } from "../application/event-draft"
import { matchAtNew } from "../application/on-field"
import type { EventSheetProps } from "./correct-event-sheet"
import { EventSteps, GOAL_CHOICE, type EventStep } from "./event-steps"
import { QuestionSheet } from "../../forms/question-sheet"
import { useEventChange } from "./use-event-change"

/** Mounted again each time that it opens. */
export function LateGoalSheet({ isOpen, assistsEnabled, blockedReason, onClose, onHold, ...props }: EventSheetProps) {
  const [step, setStep] = useState<EventStep>("author")
  const [draft, setDraft] = useState<EventDraft | null>(null)
  const [minute, setMinute] = useState("")
  const { submit, error, isPending } = useEventChange({ ...props, onDone: onClose })

  return (
    <QuestionSheet isOpen={isOpen} step={step} onClose={() => (isPending ? undefined : onClose())} onHold={onHold}>
      <EventSteps
        title="Adicionar gol esquecido"
        match={matchAtNew(props.confirmed, minuteSOf(minute), deviceMoment())}
        assistsEnabled={assistsEnabled}
        choice={GOAL_CHOICE}
        step={step}
        onStep={setStep}
        draft={draft}
        onDraft={setDraft}
        isSaving={isPending}
      >
        <LateGoalEnd
          minute={minute}
          onMinute={(typed) => setMinute(minuteDigits(typed))}
          failure={error}
          blockedReason={blockedReason}
          isSaving={isPending}
          onSave={() => {
            if (draft) submit({ type: "late", goal: lateGoalOf(draft, minute, assistsEnabled) })
          }}
        />
      </EventSteps>
    </QuestionSheet>
  )
}

type LateGoalEndProps = {
  minute: string
  onMinute: (typed: string) => void
  failure: Error | null
  /** Why it cannot be saved for now. */
  blockedReason: string | undefined
  isSaving: boolean
  onSave: () => void
}

function LateGoalEnd({ minute, onMinute, failure, blockedReason, isSaving, onSave }: LateGoalEndProps) {
  const settled = useSettled(blockedReason)
  const { minuteS: minuteError } = fieldErrorsOf(failure)
  return (
    <>
      <TextField
        label="Minuto (opcional)"
        inputMode="numeric"
        className="font-num text-lg font-semibold"
        value={minute}
        onChange={onMinute}
        error={minuteError}
        readOnly={isSaving}
      />
      {failure && !minuteError ? <SaveFailure error={failure} /> : null}
      <BlockedReason reason={blockedReason} isInDialog>
        {(blockedById) => (
          <SaveButton isSaving={isSaving} blockedById={blockedById} onClick={settled(onSave)}>
            Salvar
          </SaveButton>
        )}
      </BlockedReason>
    </>
  )
}
