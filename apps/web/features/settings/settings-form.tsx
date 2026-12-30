import { type ComponentProps, type FormEvent, type ReactNode, type RefObject } from "react"
import { GROUP_SETTINGS_RANGES, type Venue } from "@meujogo/shared"
import { ChoiceField } from "@meujogo/ui/components/mj/choice-field"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import { NumberStepper } from "@meujogo/ui/components/mj/number-stepper"
import { OptionCard, OptionCardGroup } from "@meujogo/ui/components/mj/option-card"
import { SwitchField } from "@meujogo/ui/components/mj/switch-field"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { FieldDescription } from "@meujogo/ui/components/ui/field"
import { iconPath } from "@meujogo/ui/icons"
import { courtsScreenPath } from "../courts/court-names"
import { CourtSelect } from "../courts/court-select"
import { LeaveLink } from "../forms/leave-link"
import { Panel } from "../forms/panel"
import type { NumberSetting, SettingsEdits, SettingsErrors, SettingsFields } from "./settings-draft"
import { DRAW_MODES, GOALKEEPER_MODES, LEFTOVER_POLICIES, NUMBER_LABELS, ROTATION_MODES, SETTING_LABELS } from "./settings-labels"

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
  /** Decides when a link may leave the screen. */
  onLeave: (leave: () => void) => void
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
  onLeave,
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
              <LeaveLink
                href={`${courtsPath}/${fields.defaultVenueId}`}
                onLeave={onLeave}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Adicionar coletes à quadra
              </LeaveLink>
            ) : null}
          </div>
          {stepper("sessionDurationMin")}
          {stepper("matchDurationMin")}
          <SwitchField
            label={SETTING_LABELS.changeover}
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
            label={SETTING_LABELS.assistsEnabled}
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
          <DefaultCourtField
            label="Quadra padrão"
            courts={courts}
            newCourtPath={`${courtsPath}/new`}
            onLeave={onLeave}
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

type DefaultCourtFieldProps = ComponentProps<typeof CourtSelect> & {
  newCourtPath: string
  onLeave: (leave: () => void) => void
}

function DefaultCourtField({ courts, newCourtPath, onLeave, error, ...props }: DefaultCourtFieldProps) {
  const active = courts.filter(({ isArchived }) => !isArchived)
  if (active.length > 0) return <CourtSelect courts={active} error={error} {...props} />

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-fg-2">Nenhuma quadra ainda.</p>
      <LeaveLink href={newCourtPath} onLeave={onLeave} className={buttonVariants({ variant: "secondary" })}>
        Adicionar quadra
      </LeaveLink>
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
    </div>
  )
}
