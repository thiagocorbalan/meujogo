import { useEffect, useRef } from "react"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useNavigation } from "../../navigation/navigation"
import { nextMatchPath } from "../../sessions/session-paths"
import type { ReceivedMatch } from "../application/match-gateway"
import type { MatchPlace } from "./match-queries"
import { endedText } from "./match-texts"

type MatchEndOptions = {
  place: MatchPlace
  /** As the server last gave it. */
  match: ReceivedMatch
  /** Whether it was read since the screen opened, and is not just what was kept from before. */
  isRead: boolean
  isOperator: boolean
  /** While there is something open that leaving would throw away. */
  isHeld: boolean
}

/**
 * For who operates the match: tells who else ended it, and leads to what comes next once it is over. Not after a choice
 * that a correction asked for, because the correction may have been a mistake, and is undone from here.
 */
export function useMatchEnd({ place: { slug, sessionId }, match, isRead, isOperator, isHeld }: MatchEndOptions) {
  const navigation = useNavigation()
  const path = nextMatchPath(slug, sessionId)
  /** A match that was already over when the screen opened did not end here. */
  const seen = useRef<ReceivedMatch | null>(null)
  const isLeaving = useRef(false)
  const isEndingHere = useRef(false)

  useEffect(() => {
    if (!isRead) return
    const before = seen.current
    seen.current = match
    if (before && isOperator) {
      const hasEndedNow = match.endedAt !== null && match.endedAt !== before.endedAt
      // Without a name, nobody else can be told apart from who ended it here.
      const isMine = match.endedBy ? match.endedBy.isMe : isEndingHere.current
      if (hasEndedNow && !isMine) toast.info(endedText(match))
      const couldGoOn = before.status === "in_progress" || before.canReopen
      if (couldGoOn && match.status === "finished") isLeaving.current = true
    }
    // While the screen was held, a correction can ask who stays, and the person can stop operating the match.
    if (match.status !== "finished" || !isOperator) isLeaving.current = false
    if (!isLeaving.current || isHeld) return
    isLeaving.current = false
    navigation.replace(path)
  }, [match, isRead, isOperator, isHeld, navigation, path])

  return {
    /** Whoever ends the match saw it being played, even if it was not read since the screen opened. */
    noteEnding() {
      seen.current ??= match
      isEndingHere.current = true
    },
  }
}
