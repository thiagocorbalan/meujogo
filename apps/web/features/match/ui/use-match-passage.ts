import { useEffect, useRef } from "react"
import { useSearchParams } from "next/navigation"
import type { Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useNavigation } from "../../navigation/navigation"
import { matchPath } from "../../sessions/session-paths"
import { openMatchOf } from "../../sessions/session-status"
import type { ReceivedMatch } from "../application/match-gateway"
import type { MatchPlace } from "./match-queries"
import { startedText } from "./match-texts"

type MatchPassageOptions = {
  place: MatchPlace
  /** As the server last gave it. */
  match: ReceivedMatch
  /** Whether the server gave it since the screen opened. */
  isFromApi: boolean
  /** Missing until it is read. */
  session: Session | null | undefined
  isOperator: boolean
  /** While there is something open that leaving would throw away. */
  isHeld: boolean
}

/** For who only watches: leads from a match that ended on this screen to the one that started after it. */
export function useMatchPassage({ place: { slug, sessionId }, match, isFromApi, session, isOperator, isHeld }: MatchPassageOptions): void {
  const navigation = useNavigation()
  const tab = useSearchParams().get("tab")
  const hasSeenOpen = useRef(false)
  const hasPassed = useRef(false)
  const { number, status } = match
  const open = session?.status === "in_progress" ? openMatchOf(session) : undefined
  // There is never another one next to a match that is still open, so this one is over, even if that is not read yet.
  const started = open && open.number > number ? open : undefined

  useEffect(() => {
    if (isFromApi && status !== "finished") hasSeenOpen.current = true
    if (!started || !hasSeenOpen.current || hasPassed.current || isOperator || isHeld) return
    hasPassed.current = true
    // Outside of the screen, which goes away with its match.
    toast.info(startedText(started))
    const path = matchPath(slug, sessionId, started.id)
    navigation.replace(tab ? `${path}?${new URLSearchParams({ tab }).toString()}` : path)
  }, [tab, isFromApi, status, started, isOperator, isHeld, navigation, slug, sessionId])
}
