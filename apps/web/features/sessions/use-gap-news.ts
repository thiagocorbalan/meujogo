import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { nextMatchQuery } from "./next-match-queries"
import type { Gap } from "./next-match-view"
import { sessionQuery } from "./session-queries"

/** What other devices changed while the person was deciding, to tell until the next decision. */
export function useGapNews(slug: string, gap: Gap) {
  const queryClient = useQueryClient()
  const { session, next } = gap
  const [texts, setTexts] = useState<readonly string[]>([])
  const [seen, setSeen] = useState(gap)
  /** From here, so what changes meanwhile is no news. */
  const [isWriting, setIsWriting] = useState(false)
  /** What the last write from here left, which can get to the screen only after the write is over. */
  const [written, setWritten] = useState<Partial<Gap>>({})

  let before: Gap | null = null
  if (seen.session !== session || seen.next !== next) {
    setSeen(gap)
    if (!isWriting) {
      const isSessionNew = seen.session !== session
      const isNextNew = seen.next !== next
      // What the write left can also be read over before it gets to the screen.
      before = {
        session: isSessionNew ? (written.session ?? seen.session) : session,
        next: isNextNew ? (written.next ?? seen.next) : next,
      }
      setWritten({
        session: isSessionNew ? undefined : written.session,
        next: isNextNew ? undefined : written.next,
      })
    }
  }

  return {
    texts,
    /** How it was, only while the screen is drawn for the first time with what another device changed. */
    before,
    tell(news: readonly string[]) {
      if (news.length > 0) setTexts((told) => [...new Set([...told, ...news])])
    },
    forget: () => setTexts([]),
    beginWrite: () => setIsWriting(true),
    /** Gives what the write left, for who tells what else changed meanwhile. */
    endWrite(): Gap {
      const left = {
        session: queryClient.getQueryData(sessionQuery(slug, session.id).queryKey) ?? session,
        next: queryClient.getQueryData(nextMatchQuery(slug, session.id).queryKey) ?? next,
      }
      setIsWriting(false)
      setWritten(left)
      return left
    },
  }
}

export type GapNews = ReturnType<typeof useGapNews>
