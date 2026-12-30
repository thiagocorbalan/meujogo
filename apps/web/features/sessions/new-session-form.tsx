import type { FormEvent, RefObject } from "react"
import type { CurrentSessionResponse, Venue } from "@meujogo/shared"
import { DateTimeField } from "@meujogo/ui/components/mj/date-time-field"
import { iconPath } from "@meujogo/ui/icons"
import { CourtSelect } from "../courts/court-select"
import { Panel } from "../forms/panel"
import type { NewSessionDraft, NewSessionErrors } from "./new-session-draft"

type NewSessionFormProps = {
  id: string
  ref: RefObject<HTMLFormElement | null>
  draft: NewSessionDraft
  errors: NewSessionErrors
  courts: readonly Venue[]
  planned: CurrentSessionResponse["newSession"]
  onEdit: (change: Partial<NewSessionDraft>) => void
  onSubmit: (event: FormEvent) => void
  isLocked: boolean
  isSaving: boolean
}

export function NewSessionForm({
  id,
  ref,
  draft: { date, time, venueId },
  errors,
  courts,
  planned,
  onEdit,
  onSubmit,
  isLocked,
  isSaving,
}: NewSessionFormProps) {
  return (
    // The margins keep the field that takes the focus clear of the header and of the action bar.
    <form ref={ref} id={id} noValidate onSubmit={onSubmit} className="flex flex-col gap-3 **:scroll-my-24">
      <Panel>
        <DateTimeField
          date={date}
          time={time}
          onChange={onEdit}
          errors={errors}
          disabled={isLocked}
          readOnly={isSaving}
        />
        <CourtSelect
          label="Quadra"
          icon={iconPath("court")}
          courts={courts}
          value={venueId}
          onChange={(picked) => onEdit({ venueId: picked })}
          error={errors.venueId}
          disabled={isLocked}
          readOnly={isSaving}
        />
      </Panel>
      <Summary {...planned} />
    </form>
  )
}

function Summary({ plannedMatches, matchDurationMin }: CurrentSessionResponse["newSession"]) {
  return (
    <p className="px-4 text-sm text-muted-foreground">
      Dá <span className="font-num font-semibold">{plannedMatches}</span>{" "}
      {plannedMatches === 1 ? "partida" : "partidas"} de{" "}
      <span className="font-num font-semibold">{matchDurationMin}</span> min.
    </p>
  )
}
