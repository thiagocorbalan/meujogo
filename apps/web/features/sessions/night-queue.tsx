import { useRef } from "react"
import Link from "next/link"
import type { NextMatch, Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { iconPath } from "@meujogo/ui/icons"
import { NewTeamRow } from "./new-team-row"
import { NewTeamSheet } from "./new-team-sheet"
import { teamsInGame } from "./next-match-view"
import { attendancePath } from "./session-paths"
import { useNewTeam } from "./use-new-team"

type NightQueueProps = {
  slug: string
  session: Session
  email: string
  /** Missing until it is read, and for who does not run the game. */
  next: NextMatch | undefined
}

/** The way to the queue and, for who runs the game, the team that it can form. */
export function NightQueue({ slug, session, email, next }: NightQueueProps) {
  const newTeam = useNewTeam({ slug, session, email, next })
  const formRef = useRef<HTMLButtonElement>(null)
  return (
    <>
      <ListGroup>
        <ListRow
          start={<Icon path={iconPath("queue")} className="size-5 text-ink" />}
          title="Presença e fila"
          chevron
          href={attendancePath(slug, session.id)}
          linkComponent={Link}
        />
        {newTeam.available ? (
          <NewTeamRow
            offer={newTeam.available}
            isBusy={newTeam.isForming}
            buttonRef={formRef}
            onClick={newTeam.open}
          />
        ) : null}
      </ListGroup>
      <NewTeamSheet
        newTeam={newTeam}
        teams={teamsInGame({ session, next })}
        returnFocus={() => formRef.current ?? document.querySelector("h1")}
      />
    </>
  )
}
