import { useId, useState } from "react"
import { Icon } from "@meujogo/ui/components/icon"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import { Alert, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { Field, FieldDescription, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@meujogo/ui/components/ui/select"
import { iconPath } from "@meujogo/ui/icons"
import { cn } from "@meujogo/ui/lib/utils"
import { Panel } from "../forms/panel"
import { SIDE_NAMES } from "../lineup/lineup-texts"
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
  const isBySide = draft.goals.every(({ slot }) => "side" in slot)
  const goals = draft.goals.map((goal) => (
    <GoalSelect
      key={goal.key}
      label={labelOf(goal)}
      choice={goal.choice}
      options={goalkeeperOptions(session, draft, goal.key)}
      error={errors[goal.key]}
      readOnly={isBusy}
      isHalf={isBySide}
      onChange={(choice) => onChange(goal.key, choice)}
    />
  ))

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <SectionTitle id={titleId} title="Goleiros" />
      <Panel>
        {isBySide ? <div className="grid grid-cols-2 gap-x-3 gap-y-2 max-[359px]:gap-x-2">{goals}</div> : goals}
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
  /** Next to the other one, with the labels in one row of the grid and the rest in the next. */
  isHalf: boolean
  onChange: (choice: GoalChoice | null) => void
}

function GoalSelect({ label, choice, options, error, readOnly, isHalf, onChange }: GoalSelectProps) {
  const id = useId()
  // When the value leaves the options, Base UI chooses the one it was mounted with, as if the person had.
  // Mounted with none, it asks for `null`, which is ignored below.
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)
  const describedBy = [choice?.replacement && `${id}-line`, error && `${id}-error`].filter(Boolean).join(" ")

  return (
    <Field
      role={undefined}
      data-invalid={error ? true : undefined}
      className={cn(isHalf && "row-span-2 grid min-w-0 grid-cols-1 grid-rows-subgrid")}
    >
      <FieldLabel htmlFor={id} className={cn("wrap-anywhere", isHalf && "self-end")}>
        {label}
      </FieldLabel>
      <div className="flex min-w-0 flex-col gap-2">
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
            className={cn("w-full gap-3", isHalf && "gap-2 px-3 max-[359px]:gap-1 max-[359px]:px-2.5 max-[359px]:text-sm")}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy || undefined}
          >
            <Icon path={iconPath("goalkeeper")} className={cn(isHalf && "max-sm:hidden")} />
            <SelectValue>
              <span className="min-w-0 truncate">{choice ? displayName(choice.player) : "Sem goleiro"}</span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} className={cn(isHalf && "min-w-56")}>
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
          <FieldDescription id={`${id}-line`} className="wrap-anywhere">{displayName(choice.replacement)} entra na linha.</FieldDescription>
        ) : null}
        {error ? <ErrorMessage id={`${id}-error`}>{error}</ErrorMessage> : null}
      </div>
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
    </Alert>
  )
}

/** The side also says which team it is of, because the two trade together. */
function labelOf({ slot, team }: SetupGoal): string {
  if (!("side" in slot)) return team?.name ?? ""
  const name = SIDE_NAMES[slot.side]
  const side = name.charAt(0).toUpperCase() + name.slice(1)
  return team ? `${side} · ${team.name}` : side
}
