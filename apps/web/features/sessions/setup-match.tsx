import { useId } from "react"
import type { FieldSide } from "@meujogo/shared"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { ListGroup, ListRow, SectionTitle } from "@meujogo/ui/components/mj/list"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { Field, FieldTitle } from "@meujogo/ui/components/ui/field"
import { ToggleGroup, ToggleGroupItem } from "@meujogo/ui/components/ui/toggle-group"
import { Panel } from "../forms/panel"
import { waitingTeams, type SetupDraft, type SetupErrors, type SetupTeam } from "./setup-draft"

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

type TeamChoiceProps = {
  label: string
  teams: readonly SetupTeam[]
  value: string | null
  error: string | undefined
  isBusy: boolean
  onChange: (teamId: string | null) => void
}

/** A tap on the chosen team gives it up, which makes it available to the other side. */
function TeamChoice({ label, teams, value, error, isBusy, onChange }: TeamChoiceProps) {
  const labelId = useId()
  const errorId = useId()
  return (
    <Field role={undefined} data-invalid={error ? true : undefined}>
      <FieldTitle id={labelId}>{label}</FieldTitle>
      <ToggleGroup
        aria-labelledby={labelId}
        value={value ? [value] : []}
        onValueChange={([teamId]: string[]) => {
          if (!isBusy) onChange(teamId ?? null)
        }}
        className="w-full flex-wrap"
      >
        {teams.map(({ id, name }) => (
          <ToggleGroupItem
            key={id}
            value={id}
            aria-disabled={isBusy || undefined}
            aria-describedby={error ? errorId : undefined}
            className="h-auto min-h-10 max-w-full shrink py-2 whitespace-normal wrap-anywhere aria-disabled:opacity-45"
          >
            {name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {error ? <ErrorMessage id={errorId}>{error}</ErrorMessage> : null}
    </Field>
  )
}
