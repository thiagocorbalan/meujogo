import Link from "next/link"
import { Icon } from "@meujogo/ui/components/icon"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { iconPath } from "@meujogo/ui/icons"
import { NightMatches, NightStandings } from "../match/ui/night"
import { ProgressHero } from "./progress-hero"
import { attendancePath } from "./session-paths"
import type { TimedSession } from "./session-queries"
import { WhenAndWhere } from "./when-and-where"

/** A session that is being played. */
export function NightPanel({ slug, session }: { slug: string; session: TimedSession }) {
  return (
    <>
      <WhenAndWhere session={session} />
      <ProgressHero slug={slug} session={session} />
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
