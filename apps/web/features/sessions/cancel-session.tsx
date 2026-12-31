import type { RefObject } from "react"
import type { Session } from "@meujogo/shared"
import { weekday } from "./game-clock"
import { useCancelSession } from "./session-queries"
import { SessionQuestion } from "./session-question"
import { isUpcoming } from "./session-status"

type CancelSessionProps = {
  slug: string
  session: Session
  accountId: string
  /** What says that the game is canceled, once it is. */
  noticeRef: RefObject<HTMLElement | null>
}

export function CancelSession({ slug, session, accountId, noticeRef }: CancelSessionProps) {
  const cancellation = useCancelSession(slug, session.id, accountId)

  return (
    <div className="flex flex-col border-t border-line pt-6 empty:hidden">
      <SessionQuestion
        slug={slug}
        label="Cancelar o jogo"
        title={`Cancelar o jogo de ${weekday(session.startsAt)}?`}
        description="O jogo sai da agenda. Ninguém perde nada."
        confirmLabel="Cancelar o jogo"
        dismissLabel="Voltar"
        variant="destructive"
        confirmVariant="destructive"
        change={cancellation}
        isAvailable={isUpcoming(session.status)}
        goneCode="session_already_started"
        outcomeRef={noticeRef}
      />
    </div>
  )
}
