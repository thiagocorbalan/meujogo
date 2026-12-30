import { useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import type { GroupRole } from "@meujogo/shared"
import { useMutation } from "@tanstack/react-query"
import { clockLabel, deviceNow, useTimeReading } from "../../../lib/device-clock"
import { isAdminRole } from "../../group-shell/roles"
import { sessionPath } from "../../sessions/session-paths"
import { sessionsKey } from "../../sessions/session-queries"
import { SessionQuestion } from "../../sessions/session-question"
import type { MatchCommands } from "../application/create-match-commands"
import type { ReceivedMatch } from "../application/match-gateway"
import { remainingAt } from "../application/match-time"
import { toAppError } from "./match-errors"
import type { MatchPlace } from "./match-queries"

type FinishMatchProps = { place: MatchPlace; role: GroupRole; match: ReceivedMatch; submit: MatchCommands["submit"] }

/** Stays on the screen after the end, because the question closes only then. */
export function FinishMatch({ place: { slug, sessionId }, role, match, submit }: FinishMatchProps) {
  const router = useRouter()
  const finishing = useFinish(slug, submit)
  const remaining = useTimeReading(() => remainingAt(match, deviceNow()))
  const hasFinished = finishing.data?.status === "finished"
  const isEarly = remaining > 0

  useEffect(() => {
    if (hasFinished) router.replace(sessionPath(slug, sessionId))
  }, [hasFinished, router, slug, sessionId])

  return (
    <SessionQuestion
      slug={slug}
      label="Encerrar partida"
      title={`Encerrar a partida ${String(match.number)}?`}
      description={`${scoreLine(match)}${isEarly ? ` Ainda faltam ${clockLabel(remaining)}.` : ""}`}
      confirmLabel="Encerrar partida"
      dismissLabel="Continuar jogando"
      variant="destructive"
      change={finishing}
      isAvailable={match.status === "in_progress"}
      blockedReason={isEarly && !isAdminRole(role) ? "Só o admin pode encerrar antes" : undefined}
      goneCode="match_not_running"
    />
  )
}

function useFinish(slug: string, submit: MatchCommands["submit"]) {
  /** The question cannot be closed while it waits, so it is there for as long as this is. */
  const isAwaited = useRef(false)
  useEffect(() => {
    isAwaited.current = true
    return () => {
      isAwaited.current = false
    }
  }, [])

  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async () => {
      const submission = submit({ type: "finish" }, { isAwaited: () => isAwaited.current })
      if (submission.status !== "sent") return null
      const settlement = await submission.settled
      if (!settlement.isDone) throw toAppError(settlement.error)
      return settlement.match
    },
    networkMode: "always",
  })
}

function scoreLine({ teams, score }: ReceivedMatch): string {
  return `${teams.a.colorName} ${String(score.a)} × ${String(score.b)} ${teams.b.colorName}. O placar fica assim.`
}
