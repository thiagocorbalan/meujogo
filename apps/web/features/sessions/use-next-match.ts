import { useState } from "react"
import { awaitsNextMatch } from "@meujogo/engines"
import type { FieldSide } from "@meujogo/shared"
import { useQueryClient } from "@tanstack/react-query"
import { useRereadNextMatch, type NextMatchAnswers } from "./next-match-queries"
import { changesBetween, emptyGoalsOf, isSamePair, pairOf, withTeam, type Gap, type Pair } from "./next-match-view"
import { isSavingSession, type useStartMatch } from "./session-queries"
import type { OpenGoal } from "./setup-draft"
import type { GapNews } from "./use-gap-news"

/** How far the question about the empty goals went, which asks about one at a time. */
type Question = {
  isOpen: boolean
  /** The goals that the person already chose to leave like that. */
  leftEmpty: ReadonlySet<string>
}

const NO_QUESTION: Question = { isOpen: false, leftEmpty: new Set() }

type NextMatchOptions = {
  slug: string
  /** As the screen shows it now. */
  gap: Gap
  email: string
  starting: ReturnType<typeof useStartMatch>
  news: GapNews
}

/**
 * The two teams of the match to come, and its start. It only starts between the teams that the person saw: when another
 * device changes them, the question about the goals closes, `news` tells it, and the person decides again.
 */
export function useNextMatch({ slug, gap, email, starting, news }: NextMatchOptions) {
  const queryClient = useQueryClient()
  const { session, next } = gap
  const rereading = useRereadNextMatch(slug, session.id, email)
  const [chosen, setChosen] = useState<Pair | null>(null)
  const [question, setQuestion] = useState(NO_QUESTION)
  const pair = pairOf(next, chosen)
  const emptyGoal = question.isOpen && pair ? firstEmpty(gap, pair, question.leftEmpty) : null
  const changes = news.before ? changesBetween(news.before, gap, chosen) : []

  news.tell(changes)
  if (question.isOpen && (!emptyGoal || changes.length > 0)) setQuestion(NO_QUESTION)

  /** For every tap that decides something: whatever was told before it was already read. */
  function begin(): boolean {
    // A second tap can come before the screen is drawn again.
    if (isSavingSession(queryClient, slug)) return false
    rereading.reset()
    starting.reset()
    news.forget()
    return true
  }

  function pickTeam(side: FieldSide, teamId: string) {
    if (!pair || !begin()) return
    const picked = withTeam(pair, side, teamId)
    setChosen(isSamePair(picked, pairOf(next, null)) ? null : picked)
  }

  /** What was read again, when it is still what the person saw when they tapped. */
  function unchanged({ session: latest, next: latestNext }: NextMatchAnswers): Gap | null {
    if (!latest || !latestNext) return null
    const now = { session: latest, next: latestNext }
    const isSame = latestNext.step === next.step && latestNext.lastMatchId === next.lastMatchId && awaitsNextMatch(latest)
    return isSame && changesBetween(gap, now, chosen).length === 0 ? now : null
  }

  /** Reads everything again first: it goes on only when nothing changed since the tap. */
  function start(leftEmpty: ReadonlySet<string> = NO_QUESTION.leftEmpty) {
    if (next.step !== "ready" || !pair || !begin()) return
    setQuestion(NO_QUESTION)
    rereading.mutate(undefined, {
      onSuccess: (answers) => {
        const now = unchanged(answers)
        if (!now) return
        if (firstEmpty(now, pair, leftEmpty)) setQuestion({ isOpen: true, leftEmpty })
        else starting.mutate(pair)
      },
    })
  }

  function leaveEmpty({ key }: OpenGoal) {
    // The sheet can still be tapped on its way out.
    if (!question.isOpen || !pair || isSavingSession(queryClient, slug)) return
    const leftEmpty = new Set([...question.leftEmpty, key])
    if (firstEmpty(gap, pair, leftEmpty)) setQuestion({ isOpen: true, leftEmpty })
    else start(leftEmpty)
  }

  return {
    pair,
    isSwapped: !isSamePair(pair, pairOf(next, null)),
    emptyGoal,
    isStarting: rereading.isPending || starting.isPending,
    failure: rereading.error ?? starting.error,
    begin,
    pickTeam,
    start: () => start(),
    leaveEmpty,
    dismissGoal: () => setQuestion(NO_QUESTION),
  }
}

function firstEmpty(gap: Gap, pair: Pair, leftEmpty: ReadonlySet<string>): OpenGoal | null {
  return emptyGoalsOf(gap, pair).find(({ key }) => !leftEmpty.has(key)) ?? null
}
