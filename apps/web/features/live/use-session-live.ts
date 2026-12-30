import { useEffect, useEffectEvent, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { API_URL } from "../../lib/api-url"
import { sessionPathOf } from "../sessions/session-queries"
import { confirmLiveAccess, confirmLiveAccount } from "./live-access"
import { allKeys, changedKeys } from "./live-query-keys"
import { createLiveRefresh } from "./live-refresh"
import { openSessionStream } from "./session-stream"

export type LiveStatus = "connected" | "reconnecting"

type SessionLiveOptions = {
  onReconnected?: () => void
  /** After what may have changed was read again, for a screen that keeps more than what is cached. */
  onRead?: () => void
}

/**
 * Keeps what is cached of a session up to date while the screen is open. Use it once per screen: each use is a
 * connection. It is `connected` until the channel is lost, also while the first one opens.
 */
export function useSessionLive(
  slug: string,
  sessionId: string,
  { onReconnected, onRead }: SessionLiveOptions = {}
): LiveStatus {
  const queryClient = useQueryClient()
  const url = `${API_URL}${sessionPathOf(slug, sessionId)}/events`
  const [lostUrl, setLostUrl] = useState<string | null>(null)
  const tellReconnected = useEffectEvent(() => onReconnected?.())
  const tellRead = useEffectEvent(() => onRead?.())

  useEffect(() => {
    const place = { slug, sessionId }
    const confirmAccount = () => confirmLiveAccount(queryClient)
    const refresh = createLiveRefresh({
      client: queryClient,
      slug,
      confirmAccount,
      onDenied: () => {
        disconnect()
        setLostUrl(url)
      },
      onRead: () => tellRead(),
    })
    const stream = openSessionStream({
      createSource: () => new EventSource(url, { withCredentials: true }),
      confirmAccess: ({ isRetry }) => (isRetry ? confirmLiveAccess(queryClient, place) : confirmAccount()),
      onReady: ({ isReconnection }) => {
        setLostUrl(null)
        refresh.resume(allKeys(place))
        if (isReconnection) tellReconnected()
      },
      onUpdate: (update) => refresh.request(changedKeys(place, update)),
      onLost: () => setLostUrl(url),
    })

    function disconnect() {
      stream.close()
      refresh.stop()
    }
    function wakeWhenSeen() {
      if (document.visibilityState === "visible") stream.wake()
    }
    document.addEventListener("visibilitychange", wakeWhenSeen)
    window.addEventListener("online", stream.wake)
    return () => {
      document.removeEventListener("visibilitychange", wakeWhenSeen)
      window.removeEventListener("online", stream.wake)
      disconnect()
    }
  }, [queryClient, slug, sessionId, url])

  return lostUrl === url ? "reconnecting" : "connected"
}
