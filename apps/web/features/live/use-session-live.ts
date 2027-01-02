import { useEffect, useEffectEvent, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { API_URL } from "../../lib/api-url"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import type { LiveStatus, LostChannel } from "../connection/live-status"
import { outboxesOf } from "../connection/outboxes"
import { outdateNextMatch } from "../sessions/next-match-queries"
import { sessionPathOf } from "../sessions/session-queries"
import { confirmLiveAccess, confirmLiveAccount } from "./live-access"
import { allKeys, canChangeResult, changedKeys } from "./live-query-keys"
import { createLiveRefresh } from "./live-refresh"
import { openSessionStream } from "./session-stream"

type SessionLiveOptions = {
  onReconnected?: () => void
  /** After what may have changed was read again, for a screen that keeps more than what is cached. */
  onRead?: () => void
  /**
   * For a screen with something to fill in, which the sign-in would take away: once the session is over, the channel
   * only stops, until the person is back on this tab. Another account still takes the screen away.
   */
  staysWhenSessionIsOver?: boolean
}

/**
 * Keeps what is cached of a session up to date while the screen is open. Use it once per screen: each use is a
 * connection. It is `connected` until the channel is lost, also while the first one opens.
 */
export function useSessionLive(
  slug: string,
  sessionId: string,
  { onReconnected, onRead, staysWhenSessionIsOver = false }: SessionLiveOptions = {}
): LiveStatus {
  const queryClient = useQueryClient()
  const url = `${API_URL}${sessionPathOf(slug, sessionId)}/events`
  const [lost, setLost] = useState<{ url: string; status: LostChannel } | null>(null)
  const [openings, setOpenings] = useState(0)
  const tellReconnected = useEffectEvent(() => onReconnected?.())
  const tellRead = useEffectEvent(() => onRead?.())

  useEffect(() => {
    const place = { slug, sessionId }
    let isSessionOver = false
    const noteSessionOver = () => {
      isSessionOver = true
      if (!staysWhenSessionIsOver) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
    }
    const confirmAccount = () => confirmLiveAccount(queryClient, noteSessionOver)
    const refresh = createLiveRefresh({
      client: queryClient,
      slug,
      confirmAccount,
      onDenied: () => {
        disconnect()
        setLost({ url, status: "closed" })
      },
      onRead: () => tellRead(),
    })
    const stream = openSessionStream({
      createSource: () => new EventSource(url, { withCredentials: true }),
      confirmAccess: ({ isRetry }) => (isRetry ? confirmLiveAccess(queryClient, place, noteSessionOver) : confirmAccount()),
      onReady: ({ isReconnection }) => {
        setLost(null)
        refresh.resume(allKeys(place))
        if (isReconnection) tellReconnected()
      },
      onUpdate: (update) => {
        // Not once it is read, because the person can go to another screen before that.
        if (canChangeResult(update)) outdateNextMatch(queryClient, slug, sessionId)
        refresh.request(changedKeys(place, update))
      },
      onLost: (status) => setLost({ url, status }),
    })

    function disconnect() {
      stream.close()
      refresh.stop()
    }
    function wake() {
      if (isSessionOver && staysWhenSessionIsOver) setOpenings((count) => count + 1)
      else stream.wake()
    }
    function wakeWhenSeen() {
      if (document.visibilityState === "visible") wake()
    }
    const outboxes = outboxesOf(queryClient)
    let wasHeld = false
    /** What was held and now goes knows about the connection before the next try of the channel. */
    function wakeWithOutbox() {
      const isHeld = outboxes.get(sessionId).state === "held"
      if (wasHeld && !isHeld) wake()
      wasHeld = isHeld
    }
    const stopFollowing = outboxes.subscribe(sessionId, wakeWithOutbox)
    document.addEventListener("visibilitychange", wakeWhenSeen)
    window.addEventListener("online", wake)
    return () => {
      stopFollowing()
      document.removeEventListener("visibilitychange", wakeWhenSeen)
      window.removeEventListener("online", wake)
      disconnect()
    }
  }, [queryClient, slug, sessionId, url, staysWhenSessionIsOver, openings])

  return lost?.url === url ? lost.status : "connected"
}
