import { SheetStep } from "../../forms/sheet-step"
import type { MatchIntent } from "../application/command-of"
import type { ReceivedMatch } from "../application/match-gateway"
import { FieldPlayerPicker } from "./field-player-picker"
import { MatchSheet } from "./match-sheet"

type OwnGoalSheetProps = {
  isOpen: boolean
  match: ReceivedMatch
  onRecord: (intent: Extract<MatchIntent, { type: "own_goal" }>) => void
  onClose: () => void
}

export function OwnGoalSheet({ isOpen, match, onRecord, onClose }: OwnGoalSheetProps) {
  const title = "Quem fez contra?"

  function choose(playerId: string) {
    onRecord({ type: "own_goal", playerId })
    onClose()
  }

  return (
    <MatchSheet isOpen={isOpen} onClose={onClose}>
      <SheetStep title={title} description="O gol vai para o outro time e não conta na artilharia.">
        <FieldPlayerPicker label={title} teams={[match.teams.a, match.teams.b]} onChoose={choose} />
      </SheetStep>
    </MatchSheet>
  )
}
