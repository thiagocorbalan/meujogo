import { HeroPill } from "@meujogo/ui/components/mj/hero"
import { clockLabel, serverTimeNow, useTimeReading } from "../../lib/device-clock"
import { HeroNum } from "./hero-num"
import type { TimedSession } from "./session-queries"

type ChangeoverProps = { changeover: NonNullable<TimedSession["changeover"]>; minutes: number }

/** Only tells the time: the next match can start before or after it. */
export function Changeover({ changeover, minutes }: ChangeoverProps) {
  const remaining = useTimeReading(() => {
    const elapsedMs = serverTimeNow(changeover) - Date.parse(changeover.lastFinishedAt)
    return Math.max(0, minutes * 60 - Math.floor(elapsedMs / 1000))
  })
  if (remaining === 0) return null
  return (
    <HeroPill className="self-start">
      Troca <HeroNum>{clockLabel(remaining)}</HeroNum>
    </HeroPill>
  )
}
