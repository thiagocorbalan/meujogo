import type { Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { iconPath } from "@meujogo/ui/icons"
import { cn } from "@meujogo/ui/lib/utils"
import { courtName } from "../courts/court-names"
import { isWebLink } from "../courts/web-link"
import { dayLabel, hourLabel } from "./game-clock"

/** For a screen whose hero has something else to say. */
export function WhenAndWhere({ session: { startsAt, venue } }: { session: Session }) {
  return (
    <div className="flex flex-col items-start text-sm font-medium wrap-anywhere text-muted-foreground">
      <p className="text-[15px] text-foreground">
        <span className="font-bold">{dayLabel(startsAt)}</span> · <span className="font-bold">{hourLabel(startsAt)}</span> ·{" "}
        <span>{courtName(venue)}</span>
      </p>
      {venue.address ? <p>{venue.address}</p> : null}
      <WayThere venue={venue} className="-mb-3 text-ink" />
    </div>
  )
}

export function WayThere({ venue: { mapsUrl }, className }: { venue: Session["venue"]; className?: string }) {
  if (!mapsUrl || !isWebLink(mapsUrl)) return null
  return (
    <a
      href={mapsUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring",
        className
      )}
    >
      <Icon path={iconPath("location-outline")} className="size-5" />
      Como chegar
    </a>
  )
}
