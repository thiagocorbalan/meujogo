import type { Ref } from "react"
import { ListRow } from "@meujogo/ui/components/mj/list"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { teamNameOf, type NewTeamOffer } from "./next-match-view"

type NewTeamRowProps = {
  offer: NewTeamOffer
  isBusy: boolean
  buttonRef: Ref<HTMLButtonElement>
  onClick: () => void
}

/** Opens the sheet of the team that the queue can form. */
export function NewTeamRow({ offer: { vest }, isBusy, ...button }: NewTeamRowProps) {
  return (
    <ListRow
      height="auto"
      start={<Vest hex={vest.hex} size="lg" />}
      title={`Formar ${teamNameOf(vest)} com a fila`}
      chevron
      disabled={isBusy}
      {...button}
    />
  )
}
