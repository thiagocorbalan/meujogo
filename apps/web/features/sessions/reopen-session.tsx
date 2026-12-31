import type { Session } from "@meujogo/shared"
import { useReopenSession } from "./session-queries"
import { SessionQuestion } from "./session-question"

export function ReopenSession({ slug, session, accountId }: { slug: string; session: Session; accountId: string }) {
  const reopening = useReopenSession(slug, session.id, accountId)

  return (
    <SessionQuestion
      slug={slug}
      label="Reabrir presença"
      title="Reabrir a presença?"
      description="Os times sorteados são descartados. Depois é sortear de novo."
      confirmLabel="Reabrir"
      dismissLabel="Cancelar"
      variant="ghost"
      change={reopening}
      isAvailable={session.status === "drawn"}
      goneCode="teams_locked"
    />
  )
}
