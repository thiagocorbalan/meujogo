import Link from "next/link"
import type { GroupRole } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery } from "@tanstack/react-query"
import { isAdminRole } from "../group-shell/roles"
import { nextMatchQuery } from "./next-match-queries"
import { CHOOSE_WHO_LEAVES, enteringText } from "./next-match-texts"
import { NightMatches, NightStandings } from "./night"
import { ProgressHero } from "./progress-hero"
import { attendancePath, nextMatchPath } from "./session-paths"
import type { TimedSession } from "./session-queries"
import { isOperatorRole } from "./session-roles"
import { awaitsNextMatch } from "./session-status"
import { WhenAndWhere } from "./when-and-where"

/** A session that is being played. */
export function NightPanel({ slug, role, session }: { slug: string; role: GroupRole; session: TimedSession }) {
  const isBetweenMatches = awaitsNextMatch(session)
  const { data } = useQuery({ ...nextMatchQuery(slug, session.id), enabled: isBetweenMatches })
  // One of the two can be from before the last match ended.
  const next = isBetweenMatches && data?.lastMatchId === session.matches.at(-1)?.id ? data : undefined

  return (
    <>
      <WhenAndWhere session={session} />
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
      <NightMatches {...session} />
      <NightStandings {...session} />
      <ListGroup>
        <ListRow
          start={<Icon path={iconPath("queue")} className="size-5 text-ink" />}
          title="Presença e fila"
          chevron
          href={attendancePath(slug, session.id)}
          linkComponent={Link}
        />
      </ListGroup>
    </>
  )
}
