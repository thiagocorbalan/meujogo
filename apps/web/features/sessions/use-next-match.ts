import { useState } from "react"
import type { FieldSide, NextMatch, PlayerIdentity } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { codeOf, errorText } from "../../lib/api-client"
import {
  nextMatchQuery,
  NOT_ROTATED_TEXT,
  useApplyRotation,
  useChooseQueueTeam,
  useRereadNextMatch,
  type NextMatchAnswers,
} from "./next-match-queries"
import { changesBetween, emptyGoalsOf, isSamePair, pairOf, withTeam, type Gap, type Pair } from "./next-match-view"
import { isSavingSession, NOT_STARTED_TEXT, sessionQuery, type useStartMatch } from "./session-queries"
import type { EmptyGoal } from "./setup-draft"
import { awaitsNextMatch } from "./session-status"

/** How far the question about the empty goals went, which asks about one at a time. */
type Question = {
  isOpen: boolean
  /** The goals that the person already chose to leave like that. */
  leftEmpty: ReadonlySet<string>
}

const NO_QUESTION: Question = { isOpen: false, leftEmpty: new Set() }

/** The rotation is over, or is not of this match, and what was marked is of no use. */
const ROTATION_GONE_CODES: readonly (string | null)[] = [
  "rotation_already_applied",
  "invalid_transition",
  "queue_team_missing",
]

type NextMatchOptions = {
  slug: string
  /** As the screen shows it now. */
  gap: Gap
  email: string
  starting: ReturnType<typeof useStartMatch>
}

/**
 * What the person chooses between two matches. A match only starts between the teams that the person saw: when another
 * device changes them, whatever was being asked closes, `changes` tells it, and the person decides again.
 */
export function useNextMatch({ slug, gap, email, starting }: NextMatchOptions) {
  const queryClient = useQueryClient()
  const { session, next } = gap
  const rereading = useRereadNextMatch(slug, session.id, email, NOT_STARTED_TEXT)
  const checking = useRereadNextMatch(slug, session.id, email, NOT_ROTATED_TEXT)
  const queueing = useChooseQueueTeam(slug, session.id, email)
  const rotating = useApplyRotation(slug, session.id, email)
  const [chosen, setChosen] = useState<Pair | null>(null)
  const [marked, setMarked] = useState<readonly string[]>([])
  const [question, setQuestion] = useState(NO_QUESTION)
  const [changes, setChanges] = useState<readonly string[]>([])
  const [seen, setSeen] = useState(gap)
  /** From here, so what changes meanwhile is no news. */
  const [isWriting, setIsWriting] = useState(false)
  /** What the last write from here left, which can get to the screen only after the write is over. */
  const [written, setWritten] = useState<Partial<Gap>>({})

  const { rotation, lastMatchId } = next
  const pair = pairOf(next, chosen)
  const leavingIds = whoCanLeave(marked, rotation)
  const isSaving = [rereading, checking, queueing, rotating, starting].some(({ isPending }) => isPending)
  const emptyGoal = question.isOpen && pair ? firstEmpty(gap, pair, question.leftEmpty) : null

  if (seen.session !== session || seen.next !== next) {
    setSeen(gap)
    const unsaved = { pair: chosen, leavingIds: whoCanLeave(marked, seen.next.rotation) }
    const known = {
      session: written.session === session ? session : seen.session,
      next: written.next === next ? next : seen.next,
    }
    const news = isWriting ? [] : changesBetween(known, gap, unsaved)
    if (news.length > 0) {
      setChanges([...new Set([...changes, ...news])])
      setQuestion(NO_QUESTION)
    }
    // Otherwise they would come back by themselves with the next rotation.
    if (!rotation && marked.length > 0) setMarked([])
  }
  if (question.isOpen && !emptyGoal) setQuestion(NO_QUESTION)

  /** For every tap that decides something: whatever was told before it was already read. */
  function begin(): boolean {
    // A second tap can come before the screen is drawn again.
    if (isSavingSession(queryClient, slug)) return false
    for (const { reset } of [rereading, checking, queueing, rotating, starting]) reset()
    setChanges([])
    return true
  }

  /** Around each write that changes the teams or the queue. */
  const ownWrite = {
    begin: () => setIsWriting(true),
    end: () => {
      setIsWriting(false)
      setWritten({
        session: queryClient.getQueryData(sessionQuery(slug, session.id).queryKey) ?? undefined,
        next: queryClient.getQueryData(nextMatchQuery(slug, session.id).queryKey),
      })
    },
  }

  function pickTeam(side: FieldSide, teamId: string) {
    if (!pair || !begin()) return
    const picked = withTeam(pair, side, teamId)
    setChosen(isSamePair(picked, pairOf(next, null)) ? null : picked)
  }

  function mark(playerId: string, isMarked: boolean) {
    if (!begin()) return
    const others = leavingIds.filter((id) => id !== playerId)
    setMarked(isMarked ? [...others, playerId] : others)
  }

  function chooseQueueTeam(teamId: string) {
    if (lastMatchId === null || teamId === rotation?.team.id || !begin()) return
    ownWrite.begin()
    queueing.mutate({ matchId: lastMatchId, teamId, currentTeamId: rotation?.team.id ?? null }, { onSettled: ownWrite.end })
  }

  /** What was read again, when it is still what the person saw when they tapped. */
  function unchanged({ session: latest, next: latestNext }: NextMatchAnswers): Gap | null {
    if (!latest || !latestNext) return null
    const now = { session: latest, next: latestNext }
    const isSame = now.next.step === next.step && now.next.lastMatchId === lastMatchId && awaitsNextMatch(latest)
    return isSame && changesBetween(gap, now, { pair: chosen, leavingIds }).length === 0 ? now : null
  }

  /** The API refuses another count or another team, but does not know who the person saw entering. */
  function rotate() {
    if (lastMatchId === null || leavingIds.length !== rotation?.leavingCount || !begin()) return
    checking.mutate(undefined, {
      onSuccess: (answers) => {
        if (unchanged(answers)) saveRotation(lastMatchId, rotation.entering)
      },
    })
  }

  function saveRotation(matchId: string, entering: readonly PlayerIdentity[]) {
    ownWrite.begin()
    rotating.mutate(
      { matchId, leavingPlayerIds: [...leavingIds], enteringPlayerIds: entering.map(({ id }) => id) },
      {
        onSuccess: () => {
          setMarked([])
          toast.success("Rodízio feito.")
        },
        onError: (error) => {
          if (!ROTATION_GONE_CODES.includes(codeOf(error))) return
          // The list of who leaves goes away, and the reason would go with it.
          toast.error(errorText(error))
          rotating.reset()
          setMarked([])
        },
        onSettled: ownWrite.end,
      }
    )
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

  function leaveEmpty({ key }: EmptyGoal) {
    // The sheet can still be tapped on its way out.
    if (!question.isOpen || !pair || isSavingSession(queryClient, slug)) return
    const leftEmpty = new Set([...question.leftEmpty, key])
    if (firstEmpty(gap, pair, leftEmpty)) setQuestion({ isOpen: true, leftEmpty })
    else start(leftEmpty)
  }

  return {
    ownWrite,
    pair,
    isSwapped: !isSamePair(pair, pairOf(next, null)),
    leavingIds,
    changes,
    emptyGoal,
    isSaving,
    isStarting: rereading.isPending || starting.isPending,
    isRotating: checking.isPending || rotating.isPending,
    /** Shown as chosen while it is saved. */
    queueTeamId: queueing.isPending ? queueing.variables.teamId : (rotation?.team.id ?? null),
    startFailure: rereading.error ?? starting.error,
    rotationFailure: queueing.error ?? checking.error ?? rotating.error,
    pickTeam,
    mark,
    chooseQueueTeam,
    rotate,
    start: () => start(),
    leaveEmpty,
    dismissGoal: () => setQuestion(NO_QUESTION),
  }
}

export type NextMatchChoices = ReturnType<typeof useNextMatch>
export type OwnWrite = NextMatchChoices["ownWrite"]

/** Who was marked for one team is of no use for the other. */
function whoCanLeave(marked: readonly string[], rotation: NextMatch["rotation"]): string[] {
  return marked.filter((playerId) => rotation?.canLeave.some(({ id }) => id === playerId))
}

function firstEmpty(gap: Gap, pair: Pair, leftEmpty: ReadonlySet<string>): EmptyGoal | null {
  return emptyGoalsOf(gap, pair).find(({ key }) => !leftEmpty.has(key)) ?? null
}
