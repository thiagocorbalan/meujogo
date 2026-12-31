import { useState } from "react"
import type { NextMatch } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { codeOf, errorText, fieldErrorsOf } from "../../lib/api-client"
import { useApplyRotation, useChooseQueueTeam } from "./next-match-queries"
import { idsOf, rotationChanges, type Gap } from "./next-match-view"
import { CHANGE_TEXTS } from "./next-match-texts"
import type { GapNews } from "./use-gap-news"

/** The rotation is over, or is not of this match, and what was marked is of no use. */
const ROTATION_GONE_CODES: readonly (string | null)[] = [
  "rotation_already_applied",
  "invalid_transition",
  "queue_team_missing",
]

type QueueRotationOptions = {
  slug: string
  /** As the screen shows it now. */
  gap: Gap
  accountId: string
  news: GapNews
  /** Whether a tap can decide something now. */
  begin: () => boolean
}

/** Which team receives the queue, and who leaves it. The API is told what the person saw, and refuses anything else. */
export function useQueueRotation({ slug, gap: { session, next }, accountId, news, begin }: QueueRotationOptions) {
  const queueing = useChooseQueueTeam(slug, session.id, accountId)
  const rotating = useApplyRotation(slug, session.id, accountId)
  const [marked, setMarked] = useState<readonly string[]>([])
  const { rotation, lastMatchId } = next
  const leavingIds = whoCanLeave(marked, rotation)

  if (news.before) {
    const { rotation: before } = news.before.next
    if (whoCanLeave(marked, before).length > 0) news.tell(rotationChanges(before, rotation))
  }
  // Otherwise they would come back by themselves with the next rotation.
  if (!rotation && marked.length > 0) setMarked([])

  function decide(): boolean {
    if (!begin()) return false
    queueing.reset()
    rotating.reset()
    return true
  }

  function mark(playerId: string, isMarked: boolean) {
    if (!decide()) return
    const others = leavingIds.filter((id) => id !== playerId)
    setMarked(isMarked ? [...others, playerId] : others)
  }

  function chooseTeam(teamId: string) {
    const currentTeamId = rotation?.team.id ?? null
    if (lastMatchId === null || teamId === currentTeamId || !decide()) return
    news.beginWrite()
    queueing.mutate(
      { matchId: lastMatchId, teamId, currentTeamId },
      {
        onError: (error) => {
          if (codeOf(error) !== "queue_team_changed") return
          news.tell([queueing.isInDoubt ? CHANGE_TEXTS.queueTeamChosen : errorText(error)])
          queueing.reset()
        },
        onSettled: news.endWrite,
      }
    )
  }

  function rotate() {
    if (lastMatchId === null || leavingIds.length !== rotation?.leavingCount || !decide()) return
    news.beginWrite()
    rotating.mutate(
      { matchId: lastMatchId, leavingPlayerIds: leavingIds, enteringPlayerIds: idsOf(rotation.entering) },
      {
        onSuccess: () => {
          setMarked([])
          toast.success("Rodízio feito.")
        },
        onError: (error) => {
          const code = codeOf(error)
          if (code === "entering_players_changed") {
            news.tell([CHANGE_TEXTS.entering])
            rotating.reset()
          } else if (fieldErrorsOf(error).leavingPlayerIds) {
            news.tell([CHANGE_TEXTS.leavingTeam])
            rotating.reset()
            setMarked([])
          } else if (ROTATION_GONE_CODES.includes(code)) {
            // The list of who leaves goes away, and the reason would go with it.
            toast.error(errorText(error))
            rotating.reset()
            setMarked([])
          }
        },
        onSettled: news.endWrite,
      }
    )
  }

  return {
    /** Shown as chosen while it is saved. */
    teamId: queueing.isPending ? queueing.variables.teamId : (rotation?.team.id ?? null),
    leavingIds,
    isSaving: queueing.isPending || rotating.isPending,
    isRotating: rotating.isPending,
    failure: queueing.error ?? rotating.error,
    chooseTeam,
    mark,
    rotate,
  }
}

export type QueueRotationChoices = ReturnType<typeof useQueueRotation>

/** Who was marked for one team is of no use for the other. */
function whoCanLeave(marked: readonly string[], rotation: NextMatch["rotation"]): string[] {
  return marked.filter((playerId) => rotation?.canLeave.some(({ id }) => id === playerId))
}
