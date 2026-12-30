import { useId } from "react"
import type { FieldSide } from "@meujogo/shared"
import { ListGroup, ListRow, SectionTitle } from "@meujogo/ui/components/mj/list"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { Panel } from "../forms/panel"
import { waitingTeams, type SetupDraft, type SetupErrors } from "./setup-draft"
import { TeamChoice } from "./team-choice"

type SetupMatchProps = {
  draft: SetupDraft
  errors: SetupErrors["sides"]
  isBusy: boolean
  onChange: (side: FieldSide, teamId: string | null) => void
}

/** The two teams that play first. The others wait. */
export function SetupMatch({ draft, errors, isBusy, onChange }: SetupMatchProps) {
  const titleId = useId()
  const { teamAId, teamBId } = draft.match
  const waiting = waitingTeams(draft)

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <SectionTitle id={titleId} title="1ª partida" />
      <Panel>
        <TeamChoice
          label="Time A"
          teams={draft.teams.filter(({ id }) => id !== teamBId)}
          value={teamAId}
          error={errors.a}
          isBusy={isBusy}
          onChange={(teamId) => onChange("a", teamId)}
        />
        <TeamChoice
          label="Time B"
          teams={draft.teams.filter(({ id }) => id !== teamAId)}
          value={teamBId}
          error={errors.b}
          isBusy={isBusy}
          onChange={(teamId) => onChange("b", teamId)}
        />
      </Panel>
      {waiting.length > 0 ? (
        <ListGroup aria-label="Times que esperam">
          {waiting.map(({ id, name, vest }) => (
            <ListRow key={id} height="auto" start={<Vest hex={vest.hex} size="lg" />} title={name} meta="Aguardando" />
          ))}
        </ListGroup>
      ) : null}
    </section>
  )
}
