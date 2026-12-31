import { useEffect, useRef } from "react"
import type { GameSessionStatus } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useNavigation } from "../../navigation/navigation"
import { lostChoiceText } from "../../sessions/next-match-texts"
import { sessionPath } from "../../sessions/session-paths"
import { isOpen } from "../../sessions/session-status"
import type { MatchPlace } from "./match-queries"

type SessionEndOptions = {
  place: MatchPlace
  /** Missing until the session is read. */
  status: GameSessionStatus | undefined
  /** While there is something open that can no longer be saved. */
  isHeld: boolean
}

/** Leads to the result once the session is closed. A match of one that was already closed can still be read. */
export function useSessionEnd({ place: { slug, sessionId }, status, isHeld }: SessionEndOptions): void {
  const navigation = useNavigation()
  const wasOpen = useRef(false)
  const path = sessionPath(slug, sessionId)

  useEffect(() => {
    if (status === undefined) return
    const hasClosed = status === "closed" && wasOpen.current
    wasOpen.current = isOpen(status)
    if (!hasClosed) return
    if (isHeld) toast.info(lostChoiceText(status))
    navigation.replace(path)
  }, [status, isHeld, navigation, path])
}
