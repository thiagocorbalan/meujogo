import type { ReactNode, Ref } from "react"
import type { PlayerIdentity } from "@meujogo/shared"
import { ListRow } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { displayName } from "../players/player-names"

type PlayerRowProps = {
  player: PlayerIdentity
  end?: ReactNode
  /** Without it, the row is only read. */
  onOpen?: () => void
  buttonRef?: Ref<HTMLButtonElement>
}

export function PlayerRow({ player, end, onOpen, buttonRef }: PlayerRowProps) {
  return (
    <ListRow
      height="tall"
      self={player.isMe}
      start={<PlayerAvatar initials={initialsOf(displayName(player))} photo={player.avatarUrl ?? undefined} />}
      title={displayName(player)}
      meta={
        <>
          {player.isMe ? "Você · " : null}
          {player.type === "guest" ? "Convidado · " : null}
          ELO <span className="font-num font-semibold">{player.elo}</span>
        </>
      }
      end={end}
      onClick={onOpen}
      buttonRef={buttonRef}
    />
  )
}
