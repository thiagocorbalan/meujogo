import * as React from "react"
import { AttributeRating, type AttributeValues } from "@meujogo/ui/components/mj/attribute-rating"
import { StatusChip } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { iconPath } from "@meujogo/ui/icons"

type PlayerRatingRowProps = {
  id: string
  name: string
  initials: string
  photo?: string
  value: AttributeValues
  /** `to-save` é quem foi tocado e ainda não foi salvo. */
  status: "unrated" | "rated" | "to-save"
  /** Vem também no toque em um nível já marcado, que confirma a avaliação. */
  onRate: (id: string, value: AttributeValues) => void
  disabled?: boolean
}

/**
 * Linha de um `ListGroup` com o jogador e os três atributos dele. É memorizada: com `onRate` estável,
 * avaliar um jogador não redesenha os outros.
 */
const PlayerRatingRow = React.memo(function PlayerRatingRow({
  id,
  name,
  initials,
  photo,
  value,
  status,
  onRate,
  disabled,
}: PlayerRatingRowProps) {
  return (
    <li
      data-slot="player-rating-row"
      className="group/row pl-4 [contain-intrinsic-size:auto_20rem] [content-visibility:auto]"
    >
      <div className="flex flex-col gap-3 border-b border-line py-4 pr-4 group-last/row:border-b-0">
        <div className="flex min-h-10 items-center gap-3">
          <PlayerAvatar initials={initials} photo={photo} />
          <span className="min-w-0 flex-1 truncate text-[15px] leading-snug font-bold text-foreground">{name}</span>
          {status === "unrated" ? <StatusChip>Sem avaliação</StatusChip> : null}
          {status === "to-save" ? <StatusChip icon={iconPath("check")}>Vai ser salvo</StatusChip> : null}
        </div>
        <AttributeRating
          label={`Atributos de ${name}`}
          subject={name}
          value={value}
          onChange={(changes) => onRate(id, { ...value, ...changes })}
          whenChosenAgain="confirm"
          disabled={disabled}
        />
      </div>
    </li>
  )
})

export { PlayerRatingRow }
export type { PlayerRatingRowProps }
