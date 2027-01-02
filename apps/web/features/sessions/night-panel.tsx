import type { RefObject } from "react"
import Link from "next/link"
import { awaitsNextMatch } from "@meujogo/engines"
import type { GroupRole } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery } from "@tanstack/react-query"
import { isAdminRole } from "../group-shell/roles"
import { nextMatchQuery, useNextMatchNews } from "./next-match-queries"
import { CHOOSE_WHO_LEAVES, enteringText } from "./next-match-texts"
import { NightMatches, NightStandings } from "./night"
import { NightQueue } from "./night-queue"
import { ProgressHero } from "./progress-hero"
import { nextMatchPath } from "./session-paths"
import type { TimedSession } from "./session-queries"
import { isOperatorRole } from "./session-roles"
import { WhenAndWhere } from "./when-and-where"

type NightPanelProps = {
  slug: string
  role: GroupRole
  session: TimedSession
  accountId: string
  isUnsavedRef: RefObject<boolean>
}

/** A session that is being played. */
export function NightPanel({ slug, role, session, accountId, isUnsavedRef }: NightPanelProps) {
  const isOperator = isOperatorRole(role)
  const isBetweenMatches = awaitsNextMatch(session)
  // While a match is played, only who runs the game can do something about the next ones.
  const hasNext = isBetweenMatches || (isOperator && session.matches.length < session.plannedMatches)
  const { data } = useQuery({ ...nextMatchQuery(slug, session.id), enabled: hasNext })

  return (
    <>
      <WhenAndWhere session={session} />
      <NightProgress slug={slug} role={role} session={session} isBetweenMatches={isBetweenMatches} />
      <NightMatches slug={slug} role={role} {...session} />
      <NightStandings {...session} />
      <NightQueue
        slug={slug}
        session={session}
        accountId={accountId}
        next={isOperator ? data : undefined}
        isUnsavedRef={isUnsavedRef}
      />
    </>
  )
}

type NightProgressProps = Pick<NightPanelProps, "slug" | "role" | "session"> & { isBetweenMatches: boolean }

/** How far the night is, and who plays next. Apart, because it follows the read, which is nothing to the queue. */
function NightProgress({ slug, role, session, isBetweenMatches }: NightProgressProps) {
  const { data, isOutdated } = useNextMatchNews(slug, session.id, { enabled: isBetweenMatches })
  // One of the two can be from before the last match ended.
  const next = isBetweenMatches && !isOutdated && data?.lastMatchId === session.matches.at(-1)?.id ? data : undefined

  return (
    <>
      {next?.step === "leaving" && next.rotation && isAdminRole(role) ? (
        <ListGroup>
          <ListRow
            height="auto"
            start={<Icon path={iconPath("substitution")} className="size-5 text-ink" />}
            title={CHOOSE_WHO_LEAVES}
            meta={enteringText(next.rotation)}
            chevron
            href={nextMatchPath(slug, session.id)}
            linkComponent={Link}
          />
        </ListGroup>
      ) : null}
      <ProgressHero slug={slug} session={session} suggestion={next?.suggestion} isOperator={isOperatorRole(role)} />
    </>
  )
}
