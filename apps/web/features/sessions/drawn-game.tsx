import { useRef } from "react"
import type { AttendanceCounter, GroupSummary, Session } from "@meujogo/shared"
import { Hero, HeroNumber, HeroPill } from "@meujogo/ui/components/mj/hero"
import { useAttendance, useSaveAttendance } from "./attendance-queries"
import { HeroNum } from "./hero-num"
import { OpenSpots } from "./open-spots"
import { PlayerRow } from "./player-row"
import { isOperatorRole } from "./session-roles"
import { QueueSection, TeamSection } from "./team-section"

type DrawnGameProps = { group: GroupSummary; session: Session; email: string }

/** The teams of a game that did not start yet. */
export function DrawnGame({ group: { slug, role }, session, email }: DrawnGameProps) {
  const { attendance, savingIds } = useAttendance(slug, session)
  const save = useSaveAttendance(slug, session.id, email)
  const teamsRef = useRef<HTMLElement>(null)

  return (
    <>
      {attendance ? (
        <OpenSpots
          spots={attendance.openSpots}
          players={attendance.players}
          savingIds={savingIds}
          onPromote={isOperatorRole(role) ? (player, teamId) => save({ player, change: { teamId } }) : undefined}
          onFocusLost={() => teamsRef.current?.focus({ preventScroll: true })}
        />
      ) : null}
      <DrawnHero session={session} counter={attendance?.counter} />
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
        <QueueSection
          queue={session.queue}
          renderPlayer={(player, position) => (
            <PlayerRow
              key={player.id}
              player={player}
              end={<span className="font-num text-base font-semibold text-foreground">{position}º</span>}
            />
          )}
        />
      </section>
    </>
  )
}

type DrawnHeroProps = {
  session: Session
  /** Missing until the attendance is read. */
  counter: AttendanceCounter | undefined
}

function DrawnHero({ session, counter }: DrawnHeroProps) {
  const { teams, queue } = session
  const playerCount = teams.reduce((count, { players }) => count + players.length, 0)
  const myPlace = placeText(session)

  return (
    <Hero>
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
      {myPlace ? <p className="text-base font-bold wrap-anywhere">{myPlace}</p> : null}
    </Hero>
  )
}

/** Where the reader plays, if they are in the game. */
function placeText({ teams, queue }: Session): string | null {
  const myTeam = teams.find(({ players }) => players.some(({ isMe }) => isMe))
  if (myTeam) return `Você está no ${myTeam.name}`
  const queueIndex = queue.findIndex(({ isMe }) => isMe)
  return queueIndex === -1 ? null : `Você é o ${String(queueIndex + 1)}º na fila`
}
