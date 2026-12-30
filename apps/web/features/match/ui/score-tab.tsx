import { useLayoutEffect, useRef, useState } from "react"
import type { MatchTeam } from "@meujogo/shared"
import { AssistPicker } from "@meujogo/ui/components/mj/assist-picker"
import { OperatorActions, PlayerRow, TeamPanel } from "@meujogo/ui/components/mj/operator"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { displayName } from "../../players/player-names"
import { REPEATED_TAP_MS } from "../application/create-match-commands"
import type { ReceivedMatch } from "../application/match-gateway"
import { OwnGoalSheet } from "./own-goal-sheet"
import { PenaltySheet } from "./penalty-sheet"
import { ASSIST_STEP_MS, type Scoring } from "./use-scoring"

type ScoreTabProps = { match: ReceivedMatch; scoring: Scoring }

export function ScoreTab({ match, scoring }: ScoreTabProps) {
  const [openSheet, setOpenSheet] = useState<"own_goal" | "penalty" | null>(null)
  const { a, b } = match.teams
  const close = () => setOpenSheet(null)

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] leading-tight font-medium text-muted-foreground">Toque no jogador para marcar o gol</p>
      <div className="grid grid-cols-2 items-start gap-3">
        <TeamSide team={a} goals={match.score.a} events={match.events} scoring={scoring} />
        <TeamSide team={b} goals={match.score.b} events={match.events} scoring={scoring} />
      </div>
      <OperatorActions onOwnGoal={() => setOpenSheet("own_goal")} onPenalty={() => setOpenSheet("penalty")} />
      <OwnGoalSheet isOpen={openSheet === "own_goal"} match={match} onRecord={scoring.record} onClose={close} />
      <PenaltySheet isOpen={openSheet === "penalty"} match={match} onRecord={scoring.record} onClose={close} />
    </div>
  )
}

type TeamSideProps = { team: MatchTeam; goals: number; events: ReceivedMatch["events"]; scoring: Scoring }

function TeamSide({ team, goals, events, scoring }: TeamSideProps) {
  const { scoreGoal, chooseAssist, skipAssist, assistStep } = scoring
  const { lockedIds, lock } = useTapLock()
  const step = assistStep?.teamId === team.id ? assistStep : null
  const sideRef = useFocusKeptIn(step?.goalEventId)
  const goalsOf = (id: string) => events.filter(({ type, playerId }) => type === "goal" && playerId === id).length

  return (
    <div ref={sideRef} tabIndex={-1} className="min-w-0 rounded-xl outline-none">
      {step ? (
        <AssistPicker
          key={step.goalEventId}
          hex={team.colorHex}
          players={team.players.filter(({ id }) => id !== step.scorerId).map(avatarOf)}
          onChoose={chooseAssist}
          onSkip={skipAssist}
          durationMs={ASSIST_STEP_MS}
        />
      ) : (
        <TeamPanel hex={team.colorHex} name={team.colorName} goals={goals}>
          {team.players.map((player) => (
            <PlayerRow
              key={player.id}
              {...avatarOf(player)}
              goalkeeper={player.role === "goalkeeper"}
              goals={goalsOf(player.id)}
              disabled={lockedIds.includes(player.id)}
              onScore={() => {
                if (scoreGoal(player.id)) lock(player.id)
              }}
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
  function lock(playerId: string): void {
    setLockedIds((ids) => [...ids, playerId])
    setTimeout(() => setLockedIds((ids) => ids.filter((id) => id !== playerId)), REPEATED_TAP_MS + 1)
  }
  return { lockedIds, lock }
}

/** The row that was tapped leaves with its panel, and would take the focus of the keyboard to the top of the page. */
function useFocusKeptIn(content: string | undefined) {
  const ref = useRef<HTMLDivElement>(null)
  const hadFocus = useRef(false)

  useLayoutEffect(() => {
    if (hadFocus.current && document.activeElement === document.body) ref.current?.focus({ preventScroll: true })
    const side = ref.current
    const remember = () => (hadFocus.current = true)
    const forget = (event: FocusEvent) => {
      if (event.relatedTarget) hadFocus.current = false
    }
    side?.addEventListener("focusin", remember)
    side?.addEventListener("focusout", forget)
    return () => {
      side?.removeEventListener("focusin", remember)
      side?.removeEventListener("focusout", forget)
    }
  }, [content])
  return ref
}

function avatarOf(player: MatchTeam["players"][number]) {
  const name = displayName(player)
  return { id: player.id, name, initials: initialsOf(name), photo: player.avatarUrl ?? undefined }
}
