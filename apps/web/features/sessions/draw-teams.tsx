import { useRef, useState } from "react"
import type { PlayerIdentity, Session } from "@meujogo/shared"
import { DrawBalance } from "@meujogo/ui/components/mj/draw-balance"
import { cn } from "@meujogo/ui/lib/utils"
import { displayName } from "../players/player-names"
import { isDistributing, placeOf, type DrawBoard, type Place } from "./draw-board"
import { MoveSheet, type Destination } from "./move-sheet"
import { PlayerRow } from "./player-row"
import { QueueSection, TeamSection } from "./team-section"

type DrawTeamsProps = {
  board: DrawBoard
  session: Session
  isBusy: boolean
  /** `onUndone` is called when the player goes back to where they were. */
  onMove: (player: PlayerIdentity, to: Place, onUndone: () => void) => void
}

type Moving = {
  player: PlayerIdentity
  /** As they were when the sheet opened, so that they do not change on the way out. */
  destinations: Destination[]
  isOpen: boolean
}

/** The teams and the queue, where a tap on a player moves them. */
export function DrawTeams({ board, session, isBusy, onMove }: DrawTeamsProps) {
  const [moving, setMoving] = useState<Moving | null>(null)
  const rows = useRef(new Map<string, HTMLButtonElement>())

  function open(player: PlayerIdentity) {
    // The answer on its way can change where everybody is.
    if (isBusy) return
    setMoving({ player, destinations: destinationsOf(board, player, session), isOpen: true })
  }

  function close() {
    setMoving((current) => current && { ...current, isOpen: false })
  }

  function choose(player: PlayerIdentity, place: Place) {
    close()
    onMove(player, place, () => {
      // The row that had the focus went away with the place it was in.
      if (document.activeElement === document.body) rows.current.get(player.id)?.focus({ preventScroll: true })
    })
  }

  function trackRow(id: string, row: HTMLButtonElement) {
    rows.current.set(id, row)
    return () => {
      // In another team, the new row can be here before the old one leaves.
      if (rows.current.get(id) === row) rows.current.delete(id)
    }
  }

  const renderPlayer = (player: PlayerIdentity) => (
    <PlayerRow
      key={player.id}
      player={player}
      onOpen={board.attendanceVersion ? () => open(player) : undefined}
      buttonRef={(row) => (row ? trackRow(player.id, row) : undefined)}
    />
  )

  return (
    <section
      aria-label="Times"
      aria-busy={isBusy}
      className="flex animate-in flex-col gap-6 duration-(--mj-dur-slow) ease-out fade-in-0 slide-in-from-bottom-2"
    >
      {board.teams.map((team) => (
        <TeamSection
          key={team.name}
          team={team}
          summary={
            team.summary ? (
              <DrawBalance {...team.summary} className={cn("transition-opacity duration-150", isBusy && "opacity-50")} />
            ) : null
          }
        >
          {team.players.map(renderPlayer)}
        </TeamSection>
      ))}
      <QueueSection queue={board.queue} renderPlayer={renderPlayer} />
      {moving ? (
        <MoveSheet
          name={displayName(moving.player)}
          destinations={moving.destinations}
          isOpen={moving.isOpen}
          onChoose={(place) => choose(moving.player, place)}
          onClose={close}
          returnFocus={() => rows.current.get(moving.player.id) ?? null}
        />
      ) : null}
    </section>
  )
}

function destinationsOf(board: DrawBoard, player: PlayerIdentity, session: Session): Destination[] {
  const current = placeOf(board, player.id)
  const hasQueue = !isDistributing(session) || board.hadQueue
  const destinations: Destination[] = board.teams.map(({ name, colorHex }, place) => ({ place, label: name, colorHex }))
  if (hasQueue) destinations.push({ place: "queue", label: "Fila" })
  return destinations.filter(({ place }) => place !== current)
}
