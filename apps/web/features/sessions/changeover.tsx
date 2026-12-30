import { HeroPill } from "@meujogo/ui/components/mj/hero"
import { clockLabel, serverTimeNow, useTimeReading } from "../../lib/device-clock"
import type { Received } from "../../lib/server-clock"
import { HeroNum } from "./hero-num"

type ChangeoverProps = {
  /** The answer that `endsAtMs` came in, for the hour of the server. */
  answer: Received<{ serverNow: string }>
  endsAtMs: number
}

/** Only tells the time: the next match can start before or after it. */
export function Changeover({ answer, endsAtMs }: ChangeoverProps) {
  const remaining = useTimeReading(() => Math.max(0, Math.ceil((endsAtMs - serverTimeNow(answer)) / 1000)))
  if (remaining === 0) return null
  return (
    <HeroPill className="self-start">
      Troca <HeroNum>{clockLabel(remaining)}</HeroNum>
    </HeroPill>
  )
}
