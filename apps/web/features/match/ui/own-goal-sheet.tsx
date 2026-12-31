import { SheetStep } from "../../forms/sheet-step"
import type { EventIntent } from "../application/command-of"
import type { ReceivedMatch } from "../application/match-gateway"
import { teamsOf } from "../application/on-field"
import { FieldPlayerPicker } from "./field-player-picker"
import { QuestionSheet } from "../../forms/question-sheet"

type OwnGoalSheetProps = {
  isOpen: boolean
  match: ReceivedMatch
  /** Closes the sheet too. */
  onRecord: (intent: Extract<EventIntent, { type: "own_goal" }>) => void
  onClose: () => void
}

export function OwnGoalSheet({ isOpen, match, onRecord, onClose }: OwnGoalSheetProps) {
  const title = "Quem fez contra?"

  return (
    <QuestionSheet isOpen={isOpen} onClose={onClose}>
      <SheetStep title={title} description="O gol vai para o outro time e não conta na artilharia.">
        <FieldPlayerPicker label={title} teams={teamsOf(match)} onChoose={(playerId) => onRecord({ type: "own_goal", playerId })} />
      </SheetStep>
    </QuestionSheet>
  )
}
