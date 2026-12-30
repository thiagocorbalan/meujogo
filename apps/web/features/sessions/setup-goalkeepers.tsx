import { useId, useState } from "react"
import { Icon } from "@meujogo/ui/components/icon"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import { Alert, AlertDescription, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { Field, FieldDescription, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@meujogo/ui/components/ui/select"
import { iconPath } from "@meujogo/ui/icons"
import { Panel } from "../forms/panel"
import { displayName } from "../players/player-names"
import {
  goalkeeperOptions,
  teamsWithoutGoalkeeper,
  type DrawnSession,
  type GoalChoice,
  type SetupDraft,
  type SetupErrors,
  type SetupGoal,
  type SetupTeam,
} from "./setup-draft"

type SetupGoalkeepersProps = {
  session: DrawnSession
  draft: SetupDraft
  errors: SetupErrors["goals"]
  isBusy: boolean
  onChange: (key: string, choice: GoalChoice | null) => void
}

/** Who is in each goal: of a side or of a team, as the game was set. */
export function SetupGoalkeepers({ session, draft, errors, isBusy, onChange }: SetupGoalkeepersProps) {
  const titleId = useId()
  const missing = teamsWithoutGoalkeeper(draft)

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <SectionTitle id={titleId} title="Goleiros" />
      <Panel>
        {draft.goals.map((goal) => (
          <GoalSelect
            key={goal.key}
            label={labelOf(goal)}
            choice={goal.choice}
            options={goalkeeperOptions(session, draft, goal.key)}
            error={errors[goal.key]}
            readOnly={isBusy}
            onChange={(choice) => onChange(goal.key, choice)}
          />
        ))}
      </Panel>
      {missing.length > 0 ? <MissingNotice teams={missing} /> : null}
    </section>
  )
}

const NOBODY = "nobody"

type GoalSelectProps = {
  label: string
  choice: GoalChoice | null
  options: readonly GoalChoice[]
  error: string | undefined
  readOnly: boolean
  onChange: (choice: GoalChoice | null) => void
}

function GoalSelect({ label, choice, options, error, readOnly, onChange }: GoalSelectProps) {
  const id = useId()
  // When the value leaves the options, Base UI chooses the one it was mounted with, as if the person had.
  // Mounted with none, it asks for `null`, which is ignored below.
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)
  const describedBy = [choice?.replacement && `${id}-line`, error && `${id}-error`].filter(Boolean).join(" ")

  return (
    <Field role={undefined} data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id} className="wrap-anywhere">
        {label}
      </FieldLabel>
      <Select
        value={trigger ? (choice?.player.id ?? NOBODY) : null}
        onValueChange={(picked) => {
          if (picked !== null) onChange(options.find(({ player }) => player.id === picked) ?? null)
        }}
        readOnly={readOnly}
      >
        <SelectTrigger
          ref={setTrigger}
          id={id}
          className="w-full gap-3"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
        >
          <Icon path={iconPath("goalkeeper")} />
          <SelectValue>
            <span className="min-w-0 truncate">{choice ? displayName(choice.player) : "Sem goleiro"}</span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectItem value={NOBODY} className="min-h-11">
            Sem goleiro
          </SelectItem>
          {options.map(({ player }) => (
            <SelectItem key={player.id} value={player.id} className="min-h-11 *:shrink *:whitespace-normal">
              <span className="min-w-0 wrap-anywhere">{displayName(player)}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {choice?.replacement ? (
        <FieldDescription id={`${id}-line`}>{displayName(choice.replacement)} entra na linha.</FieldDescription>
      ) : null}
      {error ? <ErrorMessage id={`${id}-error`}>{error}</ErrorMessage> : null}
    </Field>
  )
}

function MissingNotice({ teams }: { teams: readonly SetupTeam[] }) {
  const names = teams.map(({ name }) => name).join(" e ")
  return (
    <Alert role="note">
      <Icon path={iconPath("warning")} />
      <AlertTitle className="wrap-anywhere">
        {names} {teams.length === 1 ? "está" : "estão"} sem goleiro
      </AlertTitle>
      <AlertDescription>Dá para jogar assim mesmo, ou pôr alguém no gol.</AlertDescription>
    </Alert>
  )
}

/** The side also says which team it is of, because the two trade together. */
function labelOf({ slot, team }: SetupGoal): string {
  if (!("side" in slot)) return team?.name ?? ""
  const side = slot.side === "a" ? "Lado A" : "Lado B"
  return team ? `${side} · ${team.name}` : side
}
