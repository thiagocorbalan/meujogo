import type { ReactNode, Ref } from "react"
import { GROUP_SETTINGS_RANGES, VEST_PALETTE } from "@meujogo/shared"
import { AddressField } from "@meujogo/ui/components/mj/address-field"
import { ChoiceField } from "@meujogo/ui/components/mj/choice-field"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { NumberStepper } from "@meujogo/ui/components/mj/number-stepper"
import { OptionCard, OptionCardGroup } from "@meujogo/ui/components/mj/option-card"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { VestSetEditor } from "@meujogo/ui/components/mj/vest-set-editor"
import { FieldDescription } from "@meujogo/ui/components/ui/field"
import { iconPath } from "@meujogo/ui/icons"
import { checkVests, vestErrorsOf, type CourtEdits } from "../courts/court-draft"
import { GOALKEEPER_MODES, NUMBER_LABELS, ROTATION_MODES } from "../settings/settings-labels"
import { STEPS, type GroupAnswers, type GroupErrors, type Step } from "./group-draft"

type StepProps = {
  answers: GroupAnswers
  errors: GroupErrors
  onEdit: (change: Partial<GroupAnswers>) => void
  isLocked: boolean
}

/** Without a title of its own: each field asks its question, and the title of the screen takes the focus. */
export function NameStep({ answers, errors, onEdit, isLocked, asksAccountName }: StepProps & { asksAccountName: boolean }) {
  return (
    <>
      <Panel>
        {asksAccountName ? (
          <TextField
            label="Como te chamam?"
            aria-required="true"
            autoComplete="nickname"
            autoCapitalize="words"
            enterKeyHint="next"
            value={answers.accountName}
            onChange={(accountName) => onEdit({ accountName })}
            error={errors.accountName}
            readOnly={isLocked}
          />
        ) : null}
        <TextField
          label="Como se chama o grupo?"
          aria-required="true"
          autoCapitalize="words"
          enterKeyHint="next"
          value={answers.name}
          onChange={(name) => onEdit({ name })}
          error={errors.name}
          readOnly={isLocked}
        />
      </Panel>
      <p className="text-sm text-muted-foreground">Dá para pôr emblema e cor depois, em Identidade.</p>
    </>
  )
}

type TitledStepProps = StepProps & { titleRef: Ref<HTMLHeadingElement> }

export function GoalkeeperStep({ answers, errors, onEdit, isLocked, titleRef }: TitledStepProps) {
  return (
    <div data-invalid={errors.goalkeeperMode ? true : undefined} className="flex flex-col gap-4">
      <StepTitle ref={titleRef} step={2}>
        Como funciona o gol no seu racha?
      </StepTitle>
      {errors.goalkeeperMode ? <ErrorMessage>{errors.goalkeeperMode}</ErrorMessage> : null}
      <OptionCardGroup
        aria-label="Como funciona o gol no seu racha?"
        value={answers.goalkeeperMode ?? undefined}
        onChange={(goalkeeperMode) => onEdit({ goalkeeperMode })}
        disabled={isLocked}
      >
        {GOALKEEPER_MODES.map(({ value, label, description }) => (
          <OptionCard key={value} value={value} icon={iconPath("goalkeeper")} title={label} description={description} />
        ))}
      </OptionCardGroup>
    </div>
  )
}

type FormatStepProps = TitledStepProps & { onPlayersCommit: (value: number | null) => void }

export function FormatStep({ answers, errors, onEdit, onPlayersCommit, isLocked, titleRef }: FormatStepProps) {
  return (
    <>
      <StepTitle ref={titleRef} step={3}>
        Formato
      </StepTitle>
      <Panel>
        <NumberStepper
          label="Quantos jogam na linha por time?"
          description={NUMBER_LABELS.fieldPlayersPerTeam.description}
          {...GROUP_SETTINGS_RANGES.fieldPlayersPerTeam}
          value={answers.fieldPlayersPerTeam}
          onChange={(fieldPlayersPerTeam) => onEdit({ fieldPlayersPerTeam })}
          onCommit={onPlayersCommit}
          error={errors.fieldPlayersPerTeam}
          readOnly={isLocked}
        />
        <div className="flex flex-col gap-2">
          <ChoiceField
            label="Quem fica depois da 2ª partida?"
            options={ROTATION_MODES}
            value={answers.rotationMode}
            onChange={(rotationMode) => onEdit({ rotationMode })}
            disabled={isLocked}
          />
          <FieldDescription aria-live="polite">
            {ROTATION_MODES.find(({ value }) => value === answers.rotationMode)?.description}
          </FieldDescription>
          {errors.rotationMode ? <ErrorMessage>{errors.rotationMode}</ErrorMessage> : null}
        </div>
      </Panel>
    </>
  )
}

type CourtStepProps = Omit<TitledStepProps, "onEdit"> & { onEdit: (change: CourtEdits) => void }

export function CourtStep({ answers: { venue }, errors, onEdit, isLocked, titleRef }: CourtStepProps) {
  const courtErrors = Object.fromEntries(
    Object.entries(errors).flatMap(([path, text]) => (path.startsWith("venue.") ? [[path.slice("venue.".length), text]] : []))
  )

  return (
    <>
      <StepTitle ref={titleRef} step={4}>
        Onde vocês jogam?
      </StepTitle>
      <Panel>
        <TextField
          label="Nome da quadra"
          aria-required="true"
          value={venue.name}
          onChange={(name) => onEdit({ name })}
          error={courtErrors.name ?? errors.venue}
          readOnly={isLocked}
        />
        <AddressField
          address={venue.address}
          mapsUrl={venue.mapsUrl}
          onChange={onEdit}
          errors={courtErrors}
          readOnly={isLocked}
        />
      </Panel>
      <VestSetEditor
        label="Coletes"
        palette={VEST_PALETTE}
        value={venue.vestSet}
        onChange={(vestSet) => onEdit({ vestSet })}
        validate={checkVests}
        errors={vestErrorsOf(courtErrors)}
        disabled={isLocked}
      />
    </>
  )
}

function StepTitle({ ref, step, children }: { ref: Ref<HTMLHeadingElement>; step: Step; children: string }) {
  return (
    <h2
      ref={ref}
      tabIndex={-1}
      className="w-fit rounded-sm font-heading text-[22px] leading-tight font-semibold text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <span className="sr-only">{`Passo ${String(step)} de ${String(STEPS.length)}: `}</span>
      {children}
    </h2>
  )
}

function Panel({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-5 rounded-xl bg-surface p-4">{children}</div>
}
