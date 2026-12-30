import { useState } from "react"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { SheetStep } from "../../forms/sheet-step"
import type { MatchIntent } from "../application/command-of"
import type { ReceivedMatch } from "../application/match-gateway"
import { FieldPlayerPicker } from "./field-player-picker"
import { MatchSheet } from "./match-sheet"
import { playerNameIn } from "./match-texts"

type PenaltyIntent = Extract<MatchIntent, { type: "goal" | "missed_penalty" }>

type PenaltySheetProps = {
  isOpen: boolean
  match: ReceivedMatch
  onRecord: (intent: PenaltyIntent) => void
  onClose: () => void
}

export function PenaltySheet({ isOpen, onClose, ...steps }: PenaltySheetProps) {
  return (
    <MatchSheet isOpen={isOpen} onClose={onClose}>
      <PenaltySteps {...steps} onClose={onClose} />
    </MatchSheet>
  )
}

/** Mounted again each time that the sheet opens, and so back at who takes it. */
function PenaltySteps({ match, onRecord, onClose }: Omit<PenaltySheetProps, "isOpen">) {
  const [kickerId, setKickerId] = useState<string | null>(null)

  function record(intent: PenaltyIntent) {
    onRecord(intent)
    onClose()
  }

  if (kickerId === null) {
    return (
      <SheetStep key="kicker" title="Quem bate?">
        <FieldPlayerPicker label="Quem bate?" teams={[match.teams.a, match.teams.b]} onChoose={setKickerId} />
      </SheetStep>
    )
  }
  return <ResultStep key="result" match={match} kickerId={kickerId} onRecord={record} />
}

type ResultStepProps = { match: ReceivedMatch; kickerId: string; onRecord: (intent: PenaltyIntent) => void }

function ResultStep({ match, kickerId, onRecord }: ResultStepProps) {
  const miss = (result: "saved" | "off_target") => onRecord({ type: "missed_penalty", playerId: kickerId, result })
  return (
    <SheetStep title="Deu o quê?" description={playerNameIn(match, kickerId)}>
      <ListGroup>
        <ListRow title="Gol" onClick={() => onRecord({ type: "goal", playerId: kickerId, isPenalty: true })} />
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

function hasGoalkeeperAgainst({ teams: { a, b } }: ReceivedMatch, kickerId: string): boolean {
  const other = a.players.some(({ id }) => id === kickerId) ? b : a
  return other.players.some(({ role }) => role === "goalkeeper")
}
