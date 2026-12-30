import { useState, type ReactNode } from "react"
import type { Session } from "@meujogo/shared"
import { useQuery } from "@tanstack/react-query"
import { DetailScreen } from "../group-shell/detail-screen"
import { LoadError } from "../group-shell/load-error"
import { SessionLoading } from "./session-loading"
import { SessionNotFound } from "./session-not-found"
import { sessionPath } from "./session-paths"
import { sessionQuery, useIsSavingSession } from "./session-queries"

type FreshGameProps = {
  title: string
  slug: string
  id: string
  /** The screen, once the game is read. */
  children: (session: Session) => ReactNode
}

/** Opens a screen that changes the game. A save from before it opened decides what it opens with, so it ends first. */
export function FreshGame(props: FreshGameProps) {
  const { title, slug, id } = props
  const isSaving = useIsSavingSession(slug)
  const [canOpen, setCanOpen] = useState(!isSaving)
  if (!canOpen && !isSaving) setCanOpen(true)

  if (canOpen) return <ReadGame {...props} />
  return (
    <DetailScreen title={title} parentPath={sessionPath(slug, id)}>
      <SessionLoading />
    </DetailScreen>
  )
}

function ReadGame({ title, slug, id, children }: FreshGameProps) {
  const {
    data: session,
    error,
    isFetchedAfterMount,
    refetch,
  } = useQuery({
    ...sessionQuery(slug, id),
    // The game in the cache can be older than what somebody else just saved.
    staleTime: 0,
  })

  if (session && isFetchedAfterMount) return children(session)
  return (
    <DetailScreen title={title} parentPath={sessionPath(slug, id)}>
      {session === null ? (
        <SessionNotFound slug={slug} />
      ) : error ? (
        <LoadError onRetry={() => void refetch()} />
      ) : (
        <SessionLoading />
      )}
    </DetailScreen>
  )
}
