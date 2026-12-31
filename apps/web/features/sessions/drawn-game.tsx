import { useRef } from "react"
import { useRouter } from "next/navigation"
import type { AttendanceCounter, GroupSummary, Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { Hero, HeroAction, HeroNumber, HeroPill } from "@meujogo/ui/components/mj/hero"
import { iconPath } from "@meujogo/ui/icons"
import { LoadError } from "../group-shell/load-error"
import { useAttendance, useSaveAttendance } from "./attendance-queries"
import { HeroNum } from "./hero-num"
import { OpenSpots } from "./open-spots"
import { PlayerRow } from "./player-row"
import { setupPath } from "./session-paths"
import { isOperatorRole } from "./session-roles"
import { QueueSection, TeamSection } from "./team-section"

type DrawnGameProps = { group: GroupSummary; session: Session; accountId: string }

/** The teams of a game that did not start yet. */
export function DrawnGame({ group: { slug, role }, session, accountId }: DrawnGameProps) {
  const router = useRouter()
  const { attendance, savingIds, error, reload } = useAttendance(slug, session, accountId)
  const save = useSaveAttendance(slug, session.id, accountId)
  const isOperator = isOperatorRole(role)
  const teamsRef = useRef<HTMLElement>(null)

  return (
    <>
      {attendance ? (
        <OpenSpots
          spots={attendance.openSpots}
          players={attendance.players}
          savingIds={savingIds}
          onPromote={isOperator ? (player, teamId) => save({ player, change: { teamId } }) : undefined}
          onFocusLost={() => teamsRef.current?.focus({ preventScroll: true })}
        />
      ) : error ? (
        <LoadError onRetry={reload} />
      ) : null}
      <DrawnHero
        session={session}
        counter={attendance?.counter}
        place={isOperator ? null : placeText(session)}
        onSetUp={isOperator ? () => router.push(setupPath(slug, session.id)) : undefined}
      />
      <section
        ref={teamsRef}
        tabIndex={-1}
        aria-label="Times"
        className="flex flex-col gap-6 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        {session.teams.map((team) => (
          <TeamSection key={team.id} team={team}>
            {team.players.map((player) => (
              <PlayerRow key={player.id} player={player} />
            ))}
          </TeamSection>
        ))}
        <QueueSection queue={session.queue} renderPlayer={(player) => <PlayerRow key={player.id} player={player} />} />
      </section>
    </>
  )
}

type DrawnHeroProps = {
  session: Session
  /** Missing until the attendance is read. */
  counter: AttendanceCounter | undefined
  /** Where the reader plays. */
  place: string | null
  /** Leads to the setup of the 1st match. */
  onSetUp?: () => void
}

function DrawnHero({ session: { teams, queue }, counter, place, onSetUp }: DrawnHeroProps) {
  const playerCount = teams.reduce((count, { players }) => count + players.length, 0)

  return (
    <Hero
      action={
        onSetUp ? (
          <HeroAction onClick={onSetUp}>
            <Icon path={iconPath("whistle")} />
            Preparar a 1ª partida
          </HeroAction>
        ) : undefined
      }
    >
      <div>
        <HeroNumber value={teams.length} label="times sorteados" />
        <p className="mt-1 text-sm text-white/80">
          <HeroNum>{playerCount}</HeroNum> de linha
          {queue.length > 0 ? (
            <>
              {" · "}
              <HeroNum>{queue.length}</HeroNum> na fila
            </>
          ) : null}
          {place ? <span className="block wrap-anywhere">{place}</span> : null}
        </p>
      </div>
      {counter && counter.goalkeeperLimit !== null ? (
        <HeroPill className="self-start">
          Goleiros{" "}
          <HeroNum>
            {counter.goalkeepersConfirmed}/{counter.goalkeeperLimit}
          </HeroNum>
        </HeroPill>
      ) : null}
    </Hero>
  )
}

/** `null` when the reader is not in the game. */
function placeText({ teams, queue }: Session): string | null {
  const myTeam = teams.find(({ players }) => players.some(({ isMe }) => isMe))
  if (myTeam) return `Você está no ${myTeam.name}`
  const queueIndex = queue.findIndex(({ isMe }) => isMe)
  return queueIndex === -1 ? null : `Você é o ${String(queueIndex + 1)}º na fila`
}
