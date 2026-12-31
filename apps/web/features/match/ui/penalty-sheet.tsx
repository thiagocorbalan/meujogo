import { useState } from "react"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { useSettled } from "../../../lib/use-settled"
import { SheetStep } from "../../forms/sheet-step"
import type { EventIntent } from "../application/command-of"
import type { ReceivedMatch } from "../application/match-gateway"
import { hasGoalkeeperAgainst, teamsOf } from "../application/on-field"
import { FieldPlayerPicker } from "./field-player-picker"
import { QuestionSheet } from "../../forms/question-sheet"
import { playerNameIn } from "./match-texts"

type PenaltyIntent = Extract<EventIntent, { type: "goal" | "missed_penalty" }>

type PenaltySheetProps = {
  isOpen: boolean
  match: ReceivedMatch
  /** Closes the sheet too. */
  onRecord: (intent: PenaltyIntent) => void
  onClose: () => void
}

export function PenaltySheet({ isOpen, match, onRecord, onClose }: PenaltySheetProps) {
  const [shown, setShown] = useState<{ isOpen: boolean; kickerId: string | null }>({ isOpen, kickerId: null })
  // Back at who takes it when it opens, and not as it closes, while it can still be seen.
  if (shown.isOpen !== isOpen) setShown({ isOpen, kickerId: isOpen ? null : shown.kickerId })
  const { kickerId } = shown

  return (
    <QuestionSheet isOpen={isOpen} step={kickerId ?? ""} onClose={onClose}>
      {kickerId === null ? (
        <SheetStep key="kicker" title="Quem bate?">
          <FieldPlayerPicker
            label="Quem bate?"
            teams={teamsOf(match)}
            onChoose={(playerId) => setShown({ isOpen, kickerId: playerId })}
          />
        </SheetStep>
      ) : (
        <ResultStep key="result" match={match} kickerId={kickerId} onRecord={onRecord} />
      )}
    </QuestionSheet>
  )
}

type ResultStepProps = { match: ReceivedMatch; kickerId: string; onRecord: (intent: PenaltyIntent) => void }

function ResultStep({ match, kickerId, onRecord }: ResultStepProps) {
  const record = useSettled()(onRecord)
  const miss = (result: "saved" | "off_target") => record({ type: "missed_penalty", playerId: kickerId, result })
  return (
    <SheetStep title="Deu o quê?" description={playerNameIn(match, kickerId)}>
      <ListGroup>
        <ListRow title="Gol" onClick={() => record({ type: "goal", playerId: kickerId, isPenalty: true })} />
        <ListRow
          height="auto"
          title="Defendido"
          meta={hasGoalkeeperAgainst(match, kickerId) ? undefined : "Sem goleiro registrado: a defesa não conta para ninguém."}
          onClick={() => miss("saved")}
        />
        <ListRow title="Pra fora" onClick={() => miss("off_target")} />
      </ListGroup>
    </SheetStep>
  )
}
