import { useRef, type ReactNode, type Ref } from "react"
import type { Match, MatchTeam } from "@meujogo/shared"
import { HeaderButton, ImmersiveBlock, ImmersiveHeader } from "@meujogo/ui/components/mj/header"
import { HeroPill } from "@meujogo/ui/components/mj/hero"
import { LiveBadge } from "@meujogo/ui/components/mj/live-badge"
import { MatchTimer } from "@meujogo/ui/components/mj/match-timer"
import { Scoreboard, type ScoreboardTeam } from "@meujogo/ui/components/mj/scoreboard"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@meujogo/ui/components/ui/dropdown-menu"
import { iconPath } from "@meujogo/ui/icons"
import { deviceMoment, useTimeReading } from "../../../lib/device-clock"
import { useGoBack } from "../../group-shell/use-go-back"
import { useNavigation } from "../../navigation/navigation"
import { weekday } from "../../sessions/game-clock"
import type { TimedSession } from "../../sessions/session-queries"
import type { ReceivedMatch } from "../application/match-gateway"
import { openPauseOf, remainingAt } from "../application/match-time"
import { scorersOf } from "./match-texts"

type MatchHeaderProps = {
  groupName: string
  /** Where it leads back when the match was opened by its address. */
  parentPath: string
  number?: number
  /** Still on its way when the match is the first to be read. */
  session?: TimedSession | null
  action?: ReactNode
}

export function MatchHeader({ groupName, parentPath, number, session, action }: MatchHeaderProps) {
  const goBack = useGoBack(parentPath)
  const planned = session ? ` de ${String(session.plannedMatches)}` : ""
  return (
    <ImmersiveHeader
      title={number === undefined ? "Partida" : `Partida ${String(number)}${planned}`}
      subtitle={session ? `${groupName} · ${weekday(session.startsAt)}` : groupName}
      onBack={goBack}
      action={action}
    />
  )
}

type MatchMenuProps = {
  sessionPath: string
  /** Missing while nobody can be changed. */
  onSubstitute?: () => void
  /** Missing also in a game without goalkeepers. */
  onChangeGoalkeeper?: () => void
  triggerRef?: Ref<HTMLButtonElement>
}

export function MatchMenu({ sessionPath, onSubstitute, onChangeGoalkeeper, triggerRef }: MatchMenuProps) {
  const navigation = useNavigation()
  const hasOpenedSheetRef = useRef(false)
  const opening = (open: () => void) => () => {
    hasOpenedSheetRef.current = true
    open()
  }
  return (
    <DropdownMenu
      onOpenChange={(isOpen) => {
        if (isOpen) hasOpenedSheetRef.current = false
      }}
    >
      <DropdownMenuTrigger
        ref={triggerRef}
        render={<HeaderButton tone="immersive" icon={iconPath("more-vertical")} label="Mais opções" />}
      />
      <DropdownMenuContent
        align="end"
        className="min-w-44"
        // The menu goes away after the sheet is there, and would take the focus out of it.
        finalFocus={() => !hasOpenedSheetRef.current}
      >
        {onSubstitute ? (
          <DropdownMenuItem className="min-h-11" onClick={opening(onSubstitute)}>
            Substituir jogador
          </DropdownMenuItem>
        ) : null}
        {onChangeGoalkeeper ? (
          <DropdownMenuItem className="min-h-11" onClick={opening(onChangeGoalkeeper)}>
            Trocar goleiro
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem className="min-h-11" onClick={() => navigation.push(sessionPath)}>
          Ver a sessão
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

type MatchTopProps = {
  match: ReceivedMatch
  header: ReactNode
  /** Only for who operates the match. */
  onToggleClock?: () => void
  /** Leads to all the goals, when their scorers do not fit. */
  onShowScorers: () => void
}

/** The hero of the match: who plays, the score and the time. */
export function MatchTop({ match, header, onToggleClock, onShowScorers }: MatchTopProps) {
  const { teams, score, status } = match
  return (
    <ImmersiveBlock>
      {header}
      <div className="my-3 flex min-h-7 justify-center">
        {status === "in_progress" ? <LiveBadge pulse={!openPauseOf(match)} /> : null}
        {status === "finished" ? <HeroPill>Encerrada</HeroPill> : null}
      </div>
      <Scoreboard
        home={sideOf(match, teams.a, score.a)}
        away={sideOf(match, teams.b, score.b)}
        onShowScorers={onShowScorers}
      />
      {status === "finished" ? null : <RunningTimer match={match} onToggle={onToggleClock} />}
    </ImmersiveBlock>
  )
}

/** Apart, so that each second draws only the clock. */
function RunningTimer({ match, onToggle }: { match: ReceivedMatch; onToggle?: () => void }) {
  const remaining = useTimeReading(() => remainingAt(match, deviceMoment()))
  return (
    <MatchTimer
      className="mt-4"
      remaining={remaining}
      duration={match.durationMin * 60}
      paused={openPauseOf(match) !== undefined}
      label={remaining === 0 ? "Acabou o tempo" : undefined}
      onToggle={onToggle}
    />
  )
}

function sideOf(match: Match, team: MatchTeam, goals: number): ScoreboardTeam {
  return { hex: team.colorHex, name: team.name, goals, scorers: scorersOf(match, team) }
}
