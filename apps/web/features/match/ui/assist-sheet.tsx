import { useState } from "react"
import type { MatchEvent, MatchTeam } from "@meujogo/shared"
import { AssistPicker } from "@meujogo/ui/components/mj/assist-picker"
import { useSettled } from "../../../lib/use-settled"
import { QuestionSheet } from "../../forms/question-sheet"
import { SheetStep } from "../../forms/sheet-step"
import { pickerPlayer } from "../../players/picker-player"
import type { ReceivedMatch } from "../application/match-gateway"
import { teamsOf } from "../application/on-field"
import { eventText } from "./match-texts"

type AssistSheetProps = {
  match: ReceivedMatch
  /** Without one, the sheet is closed. */
  goal: MatchEvent | undefined
  /** Who can have given the pass. */
  matesOf: (goal: MatchEvent) => MatchTeam["players"]
  /** Closes the sheet too. */
  onChoose: (goal: MatchEvent, assistPlayerId: string) => void
  onClose: () => void
  /** When the question goes away by itself, how long it stays. Then it also offers that there was no assist. */
  durationMs?: number
  onHold?: (isAsking: boolean) => void
  finalFocus?: () => HTMLElement | null
}

/** Asks who gave the pass of a goal, right after it or later in the timeline. */
export function AssistSheet({ match, goal, matesOf, onChoose, onClose, durationMs, onHold, finalFocus }: AssistSheetProps) {
  const [shown, setShown] = useState(goal)
  // Stays on the way out.
  if (goal && goal !== shown) setShown(goal)
  const team = teamsOf(match).find(({ id }) => id === shown?.teamId)
  const settled = useSettled(goal?.id)

  return (
    <QuestionSheet isOpen={goal !== undefined} onClose={onClose} onHold={onHold} finalFocus={finalFocus}>
      {shown && team ? (
        <SheetStep title="Assistência de?" description={eventText(match, shown)}>
          <AssistPicker
            key={shown.id}
            team={{ title: team.name, vestHex: team.colorHex, players: matesOf(shown).map(pickerPlayer) }}
            onChoose={settled((playerId) => {
              if (goal) onChoose(goal, playerId)
            })}
            onSkip={durationMs === undefined ? undefined : settled(onClose)}
            durationMs={durationMs}
          />
        </SheetStep>
      ) : null}
    </QuestionSheet>
  )
}
