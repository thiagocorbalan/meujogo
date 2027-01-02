import type { DayTitle } from "@meujogo/shared"
import { CardCarousel } from "@meujogo/ui/components/mj/card-carousel"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import { TitleCard } from "@meujogo/ui/components/mj/title-card"
import { playerRowOf } from "./player-row-of"

const TITLE = "Destaques da noite"

/** A card for each one who won something, also when a title is shared. */
export function DayTitles({ titles }: { titles: readonly DayTitle[] }) {
  if (titles.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle title={TITLE} />
      <CardCarousel aria-label={TITLE} className="-mx-4">
        {titles.flatMap(({ type, winners }) =>
          winners.map(({ player, value }) => {
            const { name, initials, photo } = playerRowOf(player)
            return (
              <TitleCard
                key={`${type} ${player.id}`}
                title={type}
                value={value}
                name={name}
                initials={initials}
                photo={photo}
                className="w-50"
              />
            )
          })
        )}
      </CardCarousel>
    </section>
  )
}
