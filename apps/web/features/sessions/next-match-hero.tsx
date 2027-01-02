import { useId, type ReactNode } from "react"
import type { Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { Hero, HeroAction, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { Spinner } from "@meujogo/ui/components/ui/spinner"
import { iconPath } from "@meujogo/ui/icons"
import { Changeover } from "./changeover"
import type { TimedNextMatch } from "./next-match-queries"
import { playedText, resultText } from "./next-match-texts"

type NextMatchHeroProps = {
  session: Session
  next: TimedNextMatch
  /** Why the match cannot start yet. */
  blockedReason: string | null
  isStarting: boolean
  isBusy: boolean
  onStart: () => void
}

/** The number of the match to come, and the button that starts it. */
export function NextMatchHero({ session, next, blockedReason, isStarting, isBusy, onStart }: NextMatchHeroProps) {
  const reasonId = useId()
  const number = session.matches.length + 1
  const isOff = blockedReason !== null || isBusy
  return (
    <Hero
      action={
        // Not `disabled`, which would take the focus and the reason away from the keyboard.
        <HeroAction
          aria-disabled={isOff || undefined}
          aria-busy={isStarting || undefined}
          aria-describedby={blockedReason ? reasonId : undefined}
          onClick={isOff ? undefined : onStart}
        >
          {isStarting ? (
            <Spinner aria-hidden="true" role={undefined} aria-label={undefined} />
          ) : (
            <Icon path={iconPath("whistle")} />
          )}
          Começar a partida {number}
        </HeroAction>
      }
    >
      <MatchCount value={number} total={session.plannedMatches} label="próxima partida" />
      <LastResult session={session} />
      {next.changeoverEndsAt ? <Changeover answer={next} endsAtMs={Date.parse(next.changeoverEndsAt)} /> : null}
      {blockedReason ? (
        <p id={reasonId} className="text-sm font-semibold">
          {blockedReason}
        </p>
      ) : null}
    </Hero>
  )
}

/** Every match was played, and all that is left is the action that closes the session. */
export function LastMatchHero({ session, action }: { session: Session; action: ReactNode }) {
  return (
    <Hero action={action}>
      <MatchCount value={session.matches.length} total={session.plannedMatches} label={playedText(session.plannedMatches)} />
      <LastResult session={session} />
    </Hero>
  )
}

function MatchCount({ value, total, label }: { value: number; total: number; label: string }) {
  return (
    <HeroNumber
      value={
        <>
          {value} <span className="font-body text-xl font-semibold">de</span> {total}
        </>
      }
      label={label}
    />
  )
}

function LastResult({ session }: { session: Session }) {
  const match = session.matches.at(-1)
  const text = match && resultText(match, lastTeamsOf(session))
  return text ? <p className="text-sm font-medium wrap-anywhere text-white/90">{text}</p> : null
}

/** The two of the last match, in their sides. */
export function lastTeamsOf({ matches, teams }: Session): Session["teams"] {
  const last = matches.at(-1)
  return [last?.teamAId, last?.teamBId].flatMap((teamId) => teams.filter(({ id }) => id === teamId))
}
