import { useState } from "react"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { SheetStep } from "../../forms/sheet-step"
import type { EventIntent } from "../application/command-of"
import type { ReceivedMatch } from "../application/match-gateway"
import { hasGoalkeeperAgainst, teamsOf } from "../application/on-field"
import { FieldPlayerPicker } from "./field-player-picker"
import { MatchSheet } from "./match-sheet"
import { playerNameIn } from "./match-texts"
import { useSettled } from "./use-settled"

type PenaltyIntent = Extract<EventIntent, { type: "goal" | "missed_penalty" }>

type PenaltySheetProps = {
  isOpen: boolean
  match: ReceivedMatch
  /** Closes the sheet too. */
  onRecord: (intent: PenaltyIntent) => void
  onClose: () => void
}

export function PenaltySheet({ isOpen, onClose, ...steps }: PenaltySheetProps) {
  return (
    <MatchSheet isOpen={isOpen} onClose={onClose}>
      <PenaltySteps {...steps} />
    </MatchSheet>
  )
}

/** Mounted again each time that the sheet opens, and so back at who takes it. */
function PenaltySteps({ match, onRecord }: Omit<PenaltySheetProps, "isOpen" | "onClose">) {
  const [kickerId, setKickerId] = useState<string | null>(null)

  if (kickerId === null) {
    return (
      <SheetStep key="kicker" title="Quem bate?">
        <FieldPlayerPicker label="Quem bate?" teams={teamsOf(match)} onChoose={setKickerId} />
      </SheetStep>
    )
  }
  return <ResultStep key="result" match={match} kickerId={kickerId} onRecord={onRecord} />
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
