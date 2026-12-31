import Link from "next/link"
import type { GroupSummary, Session } from "@meujogo/shared"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { ReopenSession } from "./reopen-session"
import { attendancePath, drawPath } from "./session-paths"
import { isOperatorRole } from "./session-roles"

type DrawnActionsProps = { group: GroupSummary; session: Session; accountId: string }

/**
 * What can be done with the teams. It stays on the screen in every status, because reopening closes its
 * question only after the status changes.
 */
export function DrawnActions({ group: { slug, role }, session, accountId }: DrawnActionsProps) {
  const isDrawn = session.status === "drawn"
  const isOperator = isOperatorRole(role)

  return (
    <div className="flex flex-col empty:hidden">
      {isDrawn ? (
        <Link href={attendancePath(slug, session.id)} className={buttonVariants({ variant: "ghost" })}>
          Ver a presença
        </Link>
      ) : null}
      {isDrawn && isOperator ? (
        <Link href={drawPath(slug, session.id)} className={buttonVariants({ variant: "ghost" })}>
          Ressortear
        </Link>
      ) : null}
      {isOperator ? <ReopenSession slug={slug} session={session} accountId={accountId} /> : null}
    </div>
  )
}
