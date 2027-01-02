import { useEffect, useRef, type RefObject } from "react"
import type { GroupRole } from "@meujogo/shared"
import { useMutation } from "@tanstack/react-query"
import { clockLabel, deviceMoment, useTimeReading } from "../../../lib/device-clock"
import { isAdminRole } from "../../group-shell/roles"
import { sessionsKey } from "../../sessions/session-queries"
import { SessionQuestion } from "../../sessions/session-question"
import type { MatchCommands } from "../application/create-match-commands"
import type { ReceivedMatch } from "../application/match-gateway"
import { remainingAt } from "../application/match-time"
import { toAppError } from "./match-errors"

type FinishMatchProps = {
  slug: string
  role: GroupRole
  match: ReceivedMatch
  submit: MatchCommands["submit"]
  /** Why nobody can end it for now. */
  closingBlock: string | undefined
  /** What takes the focus when the end asks something else. */
  outcomeRef?: RefObject<HTMLElement | null>
}

/** Stays on the screen after the end, because the question closes only then. */
export function FinishMatch({ slug, role, match, submit, closingBlock, outcomeRef }: FinishMatchProps) {
  const finishing = useFinish(slug, submit)
  const remaining = useTimeReading(() => remainingAt(match, deviceMoment()))
  const isEarly = remaining > 0

  return (
    <SessionQuestion
      slug={slug}
      label="Encerrar partida"
      title={`Encerrar a partida ${String(match.number)}?`}
      description={`${scoreLine(match)}${isEarly ? ` Ainda faltam ${clockLabel(remaining)}.` : ""}`}
      confirmLabel="Encerrar partida"
      dismissLabel="Continuar jogando"
      variant="destructive"
      isStacked
      change={finishing}
      isAvailable={match.status === "in_progress"}
      blockedReason={isEarly && !isAdminRole(role) ? "Só o admin pode encerrar antes" : closingBlock}
      goneCode="match_not_running"
      outcomeRef={outcomeRef}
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
      if (submission.status === "refused") throw toAppError(submission.error)
      if (submission.status === "ignored") return null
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
