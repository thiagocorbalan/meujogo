import type { Session } from "@meujogo/shared"
import { Hero, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { courtName } from "../courts/court-names"
import { dayLabel, hourLabel } from "./game-clock"
import { WayThere } from "./when-and-where"

/** A game that is over. */
export function GameHero({ session: { startsAt, venue } }: { session: Session }) {
  return (
    <Hero>
      <HeroNumber value={hourLabel(startsAt)} label={dayLabel(startsAt)} />
      <div className="flex flex-col items-start wrap-anywhere">
        <p className="text-base font-bold">{courtName(venue)}</p>
        {venue.address ? <p className="text-sm text-white/80">{venue.address}</p> : null}
        <WayThere venue={venue} className="mt-1 -mb-2" />
      </div>
    </Hero>
  )
}
