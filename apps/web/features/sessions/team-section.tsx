import type { ReactNode } from "react"
import type { PlayerIdentity, TeamIdentity } from "@meujogo/shared"
import { ListGroup, SectionTitle } from "@meujogo/ui/components/mj/list"
import { Vest } from "@meujogo/ui/components/mj/vest"

type TeamSectionProps = {
  team: Pick<TeamIdentity, "name" | "colorHex">
  /** Between the name and the players. */
  summary?: ReactNode
  /** One row per player. */
  children: ReactNode
}

export function TeamSection({ team, summary, children }: TeamSectionProps) {
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle
        title={
          <span className="flex items-center gap-2">
            <Vest hex={team.colorHex} size="lg" />
            <span className="min-w-0 wrap-anywhere">{team.name}</span>
          </span>
        }
      />
      {summary}
      <ListGroup>{children}</ListGroup>
    </section>
  )
}

type QueueSectionProps = {
  queue: readonly PlayerIdentity[]
  /** The position is from 1. */
  renderPlayer: (player: PlayerIdentity, position: number) => ReactNode
}

/** Without anybody in the queue, there is no section. */
export function QueueSection({ queue, renderPlayer }: QueueSectionProps) {
  if (queue.length === 0) return null
  return (
    <ListGroup title={`Fila · ${String(queue.length)}`}>
      {queue.map((player, index) => renderPlayer(player, index + 1))}
    </ListGroup>
  )
}
