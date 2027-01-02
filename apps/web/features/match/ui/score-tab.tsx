import { useEffect, useRef, useState } from "react"
import type { MatchEvent, MatchTeam } from "@meujogo/shared"
import { OperatorActions, PlayerRow, TeamPanel } from "@meujogo/ui/components/mj/operator"
import { pickerPlayer } from "../../players/picker-player"
import type { EventIntent } from "../application/command-of"
import { useSettled } from "../../../lib/use-settled"
import { REPEATED_TAP_MS } from "../application/create-match-commands"
import type { ReceivedMatch } from "../application/match-gateway"
import { assistantsOf } from "../application/on-field"
import { AssistSheet } from "./assist-sheet"
import { OwnGoalSheet } from "./own-goal-sheet"
import { PenaltySheet } from "./penalty-sheet"
import { UndoQuestion } from "./undo-question"
import { ASSIST_STEP_MS, type Scoring } from "./use-scoring"

type OpenSheet = "own_goal" | "penalty" | null

type ScoreTabProps = { match: ReceivedMatch; scoring: Scoring }

export function ScoreTab({ match, scoring }: ScoreTabProps) {
  const [openSheet, setOpenSheet] = useState<OpenSheet>(null)
  const [askedUndo, setAskedUndo] = useState<MatchEvent | null>(null)
  const asker = useRef<Asker | null>(null)
  const undoable = match.events.find(({ id }) => id === match.undoableEventId)
  const { a, b } = match.teams
  function close(): void {
    setOpenSheet(null)
    setAskedUndo(null)
  }

  function recordOnce(intent: EventIntent): void {
    // The sheet can still be tapped on its way out.
    if (openSheet === null) return
    scoring.record(intent)
    close()
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] leading-tight font-medium text-muted-foreground">Toque no jogador para marcar o gol</p>
      <div className="grid grid-cols-2 items-start gap-3">
        <TeamSide match={match} team={a} goals={match.score.a} scoring={scoring} onScored={(from) => (asker.current = from)} />
        <TeamSide match={match} team={b} goals={match.score.b} scoring={scoring} onScored={(from) => (asker.current = from)} />
      </div>
      <OperatorActions
        onOwnGoal={() => setOpenSheet("own_goal")}
        onPenalty={() => setOpenSheet("penalty")}
        onUndo={() => setAskedUndo(undoable ?? null)}
        undoDisabled={!undoable}
      />
      <UndoQuestion
        match={match}
        event={askedUndo}
        onConfirm={(event) => {
          scoring.undo(event)
          close()
        }}
        onClose={close}
      />
      <AssistSheet
        match={match}
        goal={scoring.askedGoal}
        matesOf={(goal) => assistantsOf(match, goal)}
        onChoose={(_, playerId) => scoring.chooseAssist(playerId)}
        onClose={scoring.skipAssist}
        durationMs={ASSIST_STEP_MS}
        finalFocus={() => (asker.current?.row?.isConnected === false ? asker.current.panel : null)}
      />
      <OwnGoalSheet isOpen={openSheet === "own_goal"} match={match} onRecord={recordOnce} onClose={close} />
      <PenaltySheet isOpen={openSheet === "penalty"} match={match} onRecord={recordOnce} onClose={close} />
    </div>
  )
}

type TeamSideProps = {
  match: ReceivedMatch
  team: MatchTeam
  goals: number
  scoring: Scoring
  onScored: (from: Asker) => void
}

/** What had the focus when a goal was scored, and where it goes back to when the player is no longer there. */
type Asker = { row: Element | null; panel: HTMLElement | null }

function TeamSide({ match, team, goals, scoring, onScored }: TeamSideProps) {
  const { scoreGoal, askedGoal } = scoring
  const { lockedIds, lock } = useTapLock()
  const panelRef = useRef<HTMLDivElement>(null)
  // The question gives the focus back to the player, where the second Enter would score again.
  const settled = useSettled(askedGoal?.id, { onlyAfterChange: true })
  const goalsOf = (id: string) => match.events.filter(({ type, playerId }) => type === "goal" && playerId === id).length

  function score(playerId: string): void {
    if (!scoreGoal(playerId)) return
    onScored({ row: document.activeElement, panel: panelRef.current })
    lock(playerId)
  }

  return (
    <div ref={panelRef} className="min-w-0">
      <TeamPanel hex={team.colorHex} name={team.colorName} goals={goals}>
        {team.players.map((player) => (
          <PlayerRow
            key={player.id}
            {...pickerPlayer(player)}
            goalkeeper={player.role === "goalkeeper"}
            goals={goalsOf(player.id)}
            disabled={lockedIds.includes(player.id)}
            onScore={() => settled(score)(player.id)}
          />
        ))}
      </TeamPanel>
    </div>
  )
}

/** Shows who just scored as locked while another tap on them would be ignored. */
function useTapLock() {
  const [lockedIds, setLockedIds] = useState<readonly string[]>([])
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const running = timers.current
    return () => running.forEach((timer) => clearTimeout(timer))
  }, [])

  function lock(playerId: string): void {
    setLockedIds((ids) => [...ids, playerId])
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      setLockedIds((ids) => ids.filter((id) => id !== playerId))
    }, REPEATED_TAP_MS + 1)
    timers.current.add(timer)
  }
  return { lockedIds, lock }
}
