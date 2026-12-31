import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent } from "react"
import type { MatchEvent, MatchTeam } from "@meujogo/shared"
import { AssistPicker } from "@meujogo/ui/components/mj/assist-picker"
import { OperatorActions, PlayerRow, TeamPanel } from "@meujogo/ui/components/mj/operator"
import { pickerPlayer } from "../../players/picker-player"
import type { EventIntent } from "../application/command-of"
import { DOUBLE_TAP_MS } from "../../../lib/double-tap"
import { REPEATED_TAP_MS } from "../application/create-match-commands"
import type { ReceivedMatch } from "../application/match-gateway"
import { assistantsOf } from "../application/on-field"
import { OwnGoalSheet } from "./own-goal-sheet"
import { PenaltySheet } from "./penalty-sheet"
import { UndoQuestion } from "./undo-question"
import { ASSIST_STEP_MS, type Scoring } from "./use-scoring"

type OpenSheet = "own_goal" | "penalty" | null

type ScoreTabProps = { match: ReceivedMatch; scoring: Scoring }

export function ScoreTab({ match, scoring }: ScoreTabProps) {
  const [openSheet, setOpenSheet] = useState<OpenSheet>(null)
  const [askedUndo, setAskedUndo] = useState<MatchEvent | null>(null)
  const undoable = match.events.find(({ id }) => id === match.undoableEventId)
  const { a, b } = match.teams
  const uncovered = useDoubleTapWait()
  function close(): void {
    setOpenSheet(null)
    setAskedUndo(null)
    uncovered.start()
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
        <TeamSide match={match} team={a} goals={match.score.a} scoring={scoring} isWaiting={uncovered.isWaiting} />
        <TeamSide match={match} team={b} goals={match.score.b} scoring={scoring} isWaiting={uncovered.isWaiting} />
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
  /** Just uncovered by a tap. */
  isWaiting: boolean
}

function TeamSide({ match, team, goals, scoring, isWaiting }: TeamSideProps) {
  const { scoreGoal, chooseAssist, skipAssist, assistStep } = scoring
  const { lockedIds, lock } = useTapLock()
  const step = assistStep?.teamId === team.id ? assistStep : null
  const asked = useDoubleTapWait()
  const answered = useDoubleTapWait()
  const focusKept = useFocusKeptIn(step?.goalEventId)
  const goalsOf = (id: string) => match.events.filter(({ type, playerId }) => type === "goal" && playerId === id).length

  function score(playerId: string): void {
    if (!scoreGoal(playerId)) return
    lock(playerId)
    asked.start()
  }

  function answer(assistPlayerId?: string): void {
    if (assistPlayerId === undefined) skipAssist()
    else chooseAssist(assistPlayerId)
    answered.start()
  }

  return (
    <div {...focusKept} tabIndex={-1} className="min-w-0 rounded-xl outline-none">
      {step ? (
        <AssistPicker
          key={step.goalEventId}
          hex={team.colorHex}
          players={assistantsOf(match, { teamId: team.id, playerId: step.scorerId }).map(pickerPlayer)}
          onChoose={answer}
          onSkip={() => answer()}
          durationMs={ASSIST_STEP_MS}
          waiting={isWaiting || asked.isWaiting}
        />
      ) : (
        <TeamPanel hex={team.colorHex} name={team.colorName} goals={goals}>
          {team.players.map((player) => (
            <PlayerRow
              key={player.id}
              {...pickerPlayer(player)}
              goalkeeper={player.role === "goalkeeper"}
              goals={goalsOf(player.id)}
              disabled={lockedIds.includes(player.id)}
              waiting={isWaiting || answered.isWaiting}
              onScore={() => score(player.id)}
            />
          ))}
        </TeamPanel>
      )}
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

/** What a tap brings up would take the second tap of a double one. */
function useDoubleTapWait() {
  const [isWaiting, setIsWaiting] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  function start(): void {
    clearTimeout(timer.current)
    setIsWaiting(true)
    timer.current = setTimeout(() => setIsWaiting(false), DOUBLE_TAP_MS)
  }
  return { isWaiting, start }
}

/** The row that was tapped leaves with its panel, and would take the focus of the keyboard to the top of the page. */
function useFocusKeptIn(content: string | undefined) {
  const ref = useRef<HTMLDivElement>(null)
  const hadFocus = useRef(false)

  useLayoutEffect(() => {
    if (hadFocus.current && document.activeElement === document.body) ref.current?.focus({ preventScroll: true })
  }, [content])

  const onFocus = () => {
    hadFocus.current = true
  }
  const onBlur = ({ relatedTarget }: FocusEvent) => {
    if (relatedTarget) hadFocus.current = false
  }
  return { ref, onFocus, onBlur }
}
