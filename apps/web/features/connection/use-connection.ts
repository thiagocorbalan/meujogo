import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { connectionView, type ConnectionView } from "./connection-view"
import type { LiveStatus } from "./live-status"
import { outboxesOf } from "./outboxes"

/** With a connection, a command takes less than this, and nothing about it has to be said. */
const LATE_AFTER_MS = 1_000

type ConnectionOptions = {
  sessionId: string
  live: LiveStatus
  /** Whether there is a match on the screen for the person to mark. */
  canMark?: boolean
  /** Whether the band is on the screen. */
  isShown?: boolean
}

/** What a screen of the session says about the connection, and what it holds back without one. */
export function useConnection({ sessionId, live, canMark = false, isShown = true }: ConnectionOptions): ConnectionView {
  const outboxes = outboxesOf(useQueryClient())
  const subscribe = useCallback((onChange: () => void) => outboxes.subscribe(sessionId, onChange), [outboxes, sessionId])
  const read = () => outboxes.get(sessionId)
  const outbox = useSyncExternalStore(subscribe, read, read)
  useEffect(() => (isShown ? outboxes.show(sessionId) : undefined), [outboxes, sessionId, isShown])
  const isLate = useIsLate(outbox.count > 0)
  return connectionView({ live, outbox, isLate, canMark })
}

function useIsLate(isWaiting: boolean): boolean {
  const [isLate, setIsLate] = useState(false)
  useEffect(() => {
    if (!isWaiting) return
    const timer = setTimeout(() => setIsLate(true), LATE_AFTER_MS)
    return () => {
      clearTimeout(timer)
      setIsLate(false)
    }
  }, [isWaiting])
  return isLate
}
