import { useState } from "react"
import { awaitsNextMatch } from "@meujogo/engines"
import type { FieldSide, NextMatch } from "@meujogo/shared"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { isInNextGoal, useChangeNextGoalkeeper, useLanded } from "./lineup-writes"
import { nextGoalsQuery, useRereadNextMatch, type NextMatchAnswers } from "./next-match-queries"
import { CHANGE_TEXTS } from "./next-match-texts"
import { changesBetween, emptyGoalsOf, isSamePair, pairOf, withTeam, type Gap, type Pair } from "./next-match-view"
import { isSavingSession, type useStartMatch } from "./session-queries"
import type { EmptyGoal, GoalkeeperRequest, OpenGoal } from "./setup-draft"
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
  accountId: string
  starting: ReturnType<typeof useStartMatch>
  news: GapNews
}

/**
 * The two teams of the match to come, and its start. It only starts between the teams that the person saw: when another
 * device changes them, the question about the goals closes, `news` tells it, and the person decides again.
 */
export function useNextMatch({ slug, gap, accountId, starting, news }: NextMatchOptions) {
  const queryClient = useQueryClient()
  const { session, next } = gap
  const rereading = useRereadNextMatch(slug, session.id, accountId)
  const [chosen, setChosen] = useState<Pair | null>(null)
  const [question, setQuestion] = useState(NO_QUESTION)
  const pair = pairOf(next, chosen)
  const isSwapped = !isSamePair(pair, pairOf(next, null))
  const filling = useChangeNextGoalkeeper(slug, session.id, accountId)
  const goalsOfChosen = useQuery({
    ...nextGoalsQuery(slug, session.id, pair ?? { teamAId: "", teamBId: "" }),
    enabled: question.isOpen && isSwapped,
  })
  const goals = (isSwapped ? goalsOfChosen.data?.goals : next.goals) ?? null
  const emptyGoal = question.isOpen && pair ? firstEmpty(session, goals, pair, question.leftEmpty) : null
  const changes = news.before ? changesBetween(news.before, gap, chosen) : []

  news.tell(changes)
  if (question.isOpen && (!emptyGoal || changes.length > 0)) setQuestion(NO_QUESTION)

  // The goal is not empty after all, and there is nothing left to tell.
  useLanded(filling, (request) => isInNextGoal(goals, pair, request))

  /** For every tap that decides something: whatever was told before it was already read. */
  function begin(): boolean {
    // A second tap can come before the screen is drawn again.
    if (isSavingSession(queryClient, slug)) return false
    rereading.reset()
    starting.reset()
    filling.reset()
    news.forget()
    return true
  }

  function pickTeam(side: FieldSide, teamId: string) {
    if (!pair || !begin()) return
    const picked = withTeam(pair, side, teamId)
    setChosen(isSamePair(picked, pairOf(next, null)) ? null : picked)
  }

  /** What was read again, when it is still what the person saw when they tapped. */
  function unchanged(base: Gap, { session: latest, next: latestNext }: NextMatchAnswers): Gap | null {
    if (!latest || !latestNext) return null
    const now = { session: latest, next: latestNext }
    const isSame = latestNext.step === base.next.step && latestNext.lastMatchId === base.next.lastMatchId && awaitsNextMatch(latest)
    return isSame && changesBetween(base, now, chosen).length === 0 ? now : null
  }

  /** Reads everything again first: it goes on only when nothing changed since the tap. */
  function start(leftEmpty: ReadonlySet<string> = NO_QUESTION.leftEmpty, base = gap) {
    if (next.step !== "ready" || !pair || !begin()) return
    setQuestion(NO_QUESTION)
    rereading.mutate(pair, {
      onSuccess: (answers) => {
        const now = unchanged(base, answers)
        if (!now) return
        if (firstEmpty(now.session, answers.goals, pair, leftEmpty)) setQuestion({ isOpen: true, leftEmpty })
        else starting.mutate(pair)
      },
    })
  }

  function leaveEmpty({ key }: OpenGoal) {
    // The sheet can still be tapped on its way out.
    if (!question.isOpen || !pair || isSavingSession(queryClient, slug)) return
    const leftEmpty = new Set([...question.leftEmpty, key])
    if (firstEmpty(session, goals, pair, leftEmpty)) setQuestion({ isOpen: true, leftEmpty })
    else start(leftEmpty)
  }

  /** Goes on to the other empty goal or, without one, to the match. */
  function fill({ slot, playerId, replacementPlayerId }: GoalkeeperRequest) {
    // The sheet can still be tapped on its way out.
    if (!question.isOpen || !pair || !emptyGoal || !begin()) return
    const { team } = emptyGoal
    news.beginWrite()
    filling.write(
      { request: { slot, inPlayerId: playerId, replacementPlayerId, nextMatch: pair } },
      {
        onSuccess: () => {
          const left = news.endWrite()
          const others = changesBetween(gap, left, chosen).filter((text) => text !== CHANGE_TEXTS.team(team.name))
          if (others.length > 0) {
            setQuestion(NO_QUESTION)
            news.tell(others)
          } else start(question.leftEmpty, left)
        },
        onError: () => void news.endWrite(),
      }
    )
  }

  /** Before a change of who plays for these teams. What the others change meanwhile is told after the answer. */
  function follow(teamIds: readonly (string | null)[]) {
    const own = session.teams.filter(({ id }) => teamIds.includes(id)).map(({ name }) => CHANGE_TEXTS.team(name))
    news.beginWrite()
    return () => news.tell(changesBetween(gap, news.endWrite(), chosen).filter((text) => !own.includes(text)))
  }

  return {
    pair,
    isSwapped,
    emptyGoal,
    isStarting: rereading.isPending || starting.isPending,
    isFilling: filling.isPending,
    failure: rereading.error ?? starting.error ?? filling.error,
    begin,
    pickTeam,
    start: () => start(),
    leaveEmpty,
    fill,
    follow,
    dismissGoal: () => setQuestion(NO_QUESTION),
  }
}

function firstEmpty(
  session: Gap["session"],
  goals: NextMatch["goals"],
  pair: Pair,
  leftEmpty: ReadonlySet<string>
): EmptyGoal | null {
  return emptyGoalsOf(session, goals, pair).find(({ key }) => !leftEmpty.has(key)) ?? null
}
