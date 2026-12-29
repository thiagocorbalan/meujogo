import { useId, useState, type FormEvent, type ReactNode, type RefObject } from "react"
import Link from "next/link"
import { GROUP_SETTINGS_RANGES, type Venue } from "@meujogo/shared"
import { ChoiceField } from "@meujogo/ui/components/mj/choice-field"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import { NumberStepper } from "@meujogo/ui/components/mj/number-stepper"
import { OptionCard, OptionCardGroup } from "@meujogo/ui/components/mj/option-card"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@meujogo/ui/components/ui/select"
import { Switch } from "@meujogo/ui/components/ui/switch"
import { iconPath } from "@meujogo/ui/icons"
import { courtName, courtsScreenPath } from "../courts/court-names"
import type { NumberSetting, SettingsEdits, SettingsErrors, SettingsFields } from "./settings-draft"
import { DRAW_MODES, GOALKEEPER_MODES, LEFTOVER_POLICIES, NUMBER_LABELS, ROTATION_MODES } from "./settings-labels"

const LEFTOVER_ICONS = { rotate_loser: "queue", substitution_only: "substitution", distribute: "group" } as const

type SettingsFormProps = {
  id: string
  ref: RefObject<HTMLFormElement | null>
  slug: string
  fields: SettingsFields
  initialElo: number
  courts: readonly Venue[]
  errors: SettingsErrors
  /** The error in the most teams is about the vests of the default court. */
  isLackingVests: boolean
  onEdit: (change: SettingsEdits) => void
  onNumberCommit: (field: NumberSetting, value: number | null) => void
  isSaving: boolean
  onSubmit: (event: FormEvent) => void
}

export function SettingsForm({
  id,
  ref,
  slug,
  fields,
  initialElo,
  courts,
  errors,
  isLackingVests,
  onEdit,
  onNumberCommit,
  isSaving,
  onSubmit,
}: SettingsFormProps) {
  const courtsPath = courtsScreenPath(slug)

  const stepper = (field: NumberSetting) => (
    <NumberStepper
      label={NUMBER_LABELS[field].label}
      description={NUMBER_LABELS[field].description}
      {...GROUP_SETTINGS_RANGES[field]}
      value={fields[field]}
      onChange={(value) => onEdit({ [field]: value })}
      onCommit={(value) => onNumberCommit(field, value)}
      error={errors[field]}
      readOnly={isSaving}
    />
  )

  return (
    // The margins keep the field that takes the focus clear of the header and of the action bar.
    <form ref={ref} id={id} noValidate onSubmit={onSubmit} className="flex flex-col gap-6 **:scroll-my-24">
      <Section title="Partida">
        <Panel>
          {stepper("fieldPlayersPerTeam")}
          <div className="flex flex-col items-start gap-2">
            {stepper("maxTeams")}
            {isLackingVests && fields.defaultVenueId ? (
              <Link
                href={`${courtsPath}/${fields.defaultVenueId}`}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Adicionar coletes à quadra
              </Link>
            ) : null}
          </div>
          {stepper("sessionDurationMin")}
          {stepper("matchDurationMin")}
          <SwitchField
            label="Tempo de troca"
            description="Uma pausa para os times trocarem."
            isOn={fields.changeoverEnabled}
            onChange={(changeoverEnabled) => onEdit({ changeoverEnabled })}
            disabled={isSaving}
          />
          {fields.changeoverEnabled ? stepper("changeoverMin") : null}
        </Panel>
      </Section>

      <Section title="Goleiros">
        <OptionCardGroup
          aria-label="Goleiros"
          value={fields.goalkeeperMode}
          onChange={(goalkeeperMode) => onEdit({ goalkeeperMode })}
          disabled={isSaving}
        >
          {GOALKEEPER_MODES.map(({ value, label, description }) => (
            <OptionCard
              key={value}
              value={value}
              icon={iconPath("goalkeeper")}
              title={label}
              description={description}
            />
          ))}
        </OptionCardGroup>
      </Section>

      <Section title="Rotação">
        <Panel>
          <Choice
            label="Quem fica depois da 2ª partida?"
            options={ROTATION_MODES}
            value={fields.rotationMode}
            onChange={(rotationMode) => onEdit({ rotationMode })}
            disabled={isSaving}
          />
        </Panel>
      </Section>

      <Section title="Sobras">
        <OptionCardGroup
          aria-label="Sobras"
          value={fields.leftoverPolicy}
          onChange={(leftoverPolicy) => onEdit({ leftoverPolicy })}
          disabled={isSaving}
        >
          {LEFTOVER_POLICIES.map(({ value, label, description }) => (
            <OptionCard
              key={value}
              value={value}
              icon={iconPath(LEFTOVER_ICONS[value])}
              title={label}
              description={description}
            />
          ))}
        </OptionCardGroup>
      </Section>

      <Section title="Sorteio">
        <Panel>
          <Choice
            label="Modo padrão"
            options={DRAW_MODES}
            value={fields.drawMode}
            onChange={(drawMode) => onEdit({ drawMode })}
            disabled={isSaving}
          />
          <SwitchField
            label="Marcar assistência"
            description="Pergunta quem deu o passe em cada gol."
            isOn={fields.assistsEnabled}
            onChange={(assistsEnabled) => onEdit({ assistsEnabled })}
            disabled={isSaving}
          />
        </Panel>
      </Section>

      <Section title="ELO">
        <Panel>
          {stepper("eloKFactor")}
          <dl className="flex items-center justify-between gap-3">
            <div className="contents">
              <dt className="text-sm font-semibold text-foreground">
                ELO inicial
                <span className="block font-normal text-muted-foreground">Todo mundo começa com ele. Não muda.</span>
              </dt>
              <dd className="font-num text-[28px] leading-none font-bold text-foreground">{initialElo}</dd>
            </div>
          </dl>
        </Panel>
      </Section>

      <Section title="Quadra">
        <Panel>
          <CourtField
            courts={courts}
            newCourtPath={`${courtsPath}/new`}
            value={fields.defaultVenueId}
            onChange={(defaultVenueId) => onEdit({ defaultVenueId })}
            error={errors.defaultVenueId}
            disabled={isSaving}
          />
        </Panel>
      </Section>

      <Section title="Entrada">
        <Panel>
          <SwitchField
            label="Aprovar quem entra"
            description="Novos membros esperam você liberar. Vale na hora, até para link já enviado."
            isOn={fields.requiresApproval}
            onChange={(requiresApproval) => onEdit({ requiresApproval })}
            disabled={isSaving}
          />
        </Panel>
      </Section>
    </form>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle title={title} />
      {children}
    </section>
  )
}

function Panel({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-5 rounded-xl bg-surface p-4">{children}</div>
}

type SwitchFieldProps = {
  label: string
  description: string
  isOn: boolean
  onChange: (isOn: boolean) => void
  disabled: boolean
}

function SwitchField({ label, description, isOn, onChange, disabled }: SwitchFieldProps) {
  const id = useId()
  return (
    <div className="flex items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <FieldDescription id={`${id}-help`}>{description}</FieldDescription>
      </div>
      <Switch
        id={id}
        checked={isOn}
        onCheckedChange={onChange}
        disabled={disabled}
        aria-describedby={`${id}-help`}
        className="after:-inset-y-2.5"
      />
    </div>
  )
}

type ChoiceProps<Value extends string> = {
  label: string
  options: readonly { value: Value; label: string; description: string }[]
  value: Value
  onChange: (value: Value) => void
  disabled: boolean
}

/** The pills, with what the chosen one means. */
function Choice<Value extends string>({ options, value, ...props }: ChoiceProps<Value>) {
  return (
    <div className="flex flex-col gap-2">
      <ChoiceField options={options} value={value} {...props} />
      <FieldDescription aria-live="polite">
        {options.find((option) => option.value === value)?.description}
      </FieldDescription>
    </div>
  )
}

type CourtFieldProps = {
  courts: readonly Venue[]
  newCourtPath: string
  value: string | null
  onChange: (id: string) => void
  error: string | undefined
  disabled: boolean
}

function CourtField({ courts, newCourtPath, value, onChange, error, disabled }: CourtFieldProps) {
  const id = useId()
  const active = courts.filter(({ isArchived }) => !isArchived)
  const chosenCourt = active.find((court) => court.id === value)
  // When the value leaves the options, Base UI chooses the one it was mounted with, as if the person had.
  // Mounted with none, it asks for `null`, which is ignored below.
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)

  if (active.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-fg-2">Nenhuma quadra ainda.</p>
        <Link href={newCourtPath} className={buttonVariants({ variant: "secondary" })}>
          Adicionar quadra
        </Link>
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      </div>
    )
  }

  return (
    <Field role={undefined} data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>Quadra padrão</FieldLabel>
      <Select
        value={trigger ? value : null}
        onValueChange={(chosen) => {
          if (chosen !== null) onChange(chosen)
        }}
        disabled={disabled}
      >
        <SelectTrigger
          ref={setTrigger}
          id={id}
          className="w-full"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        >
          <SelectValue>{chosenCourt ? courtName(chosenCourt) : "Escolha a quadra"}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {active.map((court) => (
            <SelectItem key={court.id} value={court.id} className="min-h-11 *:shrink *:whitespace-normal">
              <span className="min-w-0 wrap-anywhere">{courtName(court)}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error ? <ErrorMessage id={`${id}-error`}>{error}</ErrorMessage> : null}
    </Field>
  )
}
