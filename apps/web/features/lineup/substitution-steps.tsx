import type { ReactNode } from "react"
import { ChoiceField } from "@meujogo/ui/components/mj/choice-field"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { PlayerPicker, type PickerSection } from "@meujogo/ui/components/mj/player-picker"
import { Button } from "@meujogo/ui/components/ui/button"
import { useSettled } from "../../lib/use-settled"
import { SaveButton } from "../forms/save-button"
import { SheetStep } from "../forms/sheet-step"
import { isAmong, nameAmong } from "./who-comes-in"

export type ChangeReason = "injury" | "fatigue" | "rotation" | "none"
export type ChangeType = "temporary" | "permanent"

export type Exchange = {
  readonly outPlayerId: string
  /** `null` only in an injury. */
  readonly inPlayerId: string | null
  readonly reason: ChangeReason
  readonly type: ChangeType
}

/** What was chosen so far. */
export type ExchangeDraft = {
  readonly outPlayerId?: string
  /** Where the person saw who leaves. */
  readonly isFromGoal?: boolean
  /** `null` for nobody. */
  readonly inPlayerId?: string | null
  readonly reason: ChangeReason
  readonly type: ChangeType
}

export const NO_EXCHANGE: ExchangeDraft = { reason: "none", type: "temporary" }

export type SubstitutionStep = "leaving" | "entering" | "reason"

type SubstitutionStepsProps = {
  draft: ExchangeDraft
  onDraft: (draft: ExchangeDraft) => void
  leaving: readonly PickerSection[]
  /** Who can only leave injured, with nobody in their place: the goal has a change of its own. */
  isInGoal: (playerId: string) => boolean
  enteringFor: (outPlayerId: string) => readonly PickerSection[]
  /** What the change can be. Without it, it is not asked. */
  typesFor?: (outPlayerId: string, inPlayerId: string) => readonly ChangeType[]
  /** Who comes back does it only for the match, and is not asked for how long. */
  isComingBack?: (inPlayerId: string) => boolean
  isSaving: boolean
  /** Why it was not saved. */
  failure?: ReactNode
  onSubmit: (exchange: Exchange) => void
}

const REASONS = [
  { value: "injury", label: "Lesão" },
  { value: "fatigue", label: "Cansaço" },
  { value: "rotation", label: "Rodízio" },
  { value: "none", label: "Sem motivo" },
] as const

const TYPES = [
  { value: "temporary", label: "Temporária", description: "Só nesta partida; na próxima o time volta ao que era." },
  { value: "permanent", label: "Permanente", description: "Muda o time." },
] as const

/** Goes back by itself when who was chosen is no longer there to be. */
export function stepOf({
  draft: { outPlayerId, inPlayerId, isFromGoal = false },
  leaving,
  isInGoal,
  enteringFor,
}: Pick<SubstitutionStepsProps, "draft" | "leaving" | "isInGoal" | "enteringFor">): SubstitutionStep {
  if (outPlayerId === undefined || !isAmong(leaving, outPlayerId)) return "leaving"
  if (isInGoal(outPlayerId) !== isFromGoal) return "leaving"
  if (isFromGoal) return "reason"
  if (inPlayerId === undefined) return "entering"
  return inPlayerId === null || isAmong(enteringFor(outPlayerId), inPlayerId) ? "reason" : "entering"
}

/** Who leaves, who comes in, and why. */
export function SubstitutionSteps(props: SubstitutionStepsProps) {
  const { draft, onDraft, leaving, isInGoal, enteringFor, failure } = props
  const { outPlayerId } = draft
  const step = stepOf(props)
  const settled = useSettled(step)

  // The keys mount each step again, and its title takes the focus.
  if (step === "leaving" || outPlayerId === undefined) {
    return (
      <SheetStep key="leaving" title="Quem sai?">
        {failure}
        <Picker
          label="Quem sai?"
          sections={leaving}
          searchable={false}
          onChoose={(id) => onDraft({ ...NO_EXCHANGE, outPlayerId: id, isFromGoal: isInGoal(id) })}
        />
      </SheetStep>
    )
  }
  if (step === "entering") {
    return (
      <SheetStep key="entering" title="Quem entra?" description={`Sai ${nameAmong(leaving, outPlayerId)}`}>
        {failure}
        <Picker
          label="Quem entra?"
          sections={enteringFor(outPlayerId)}
          onChoose={(inPlayerId) => onDraft({ ...draft, inPlayerId })}
        />
        <ListGroup>
          <ListRow
            height="auto"
            title="Ninguém"
            meta="Só em caso de lesão."
            onClick={settled(() => onDraft({ ...draft, inPlayerId: null }))}
          />
        </ListGroup>
        <Button variant="ghost" onClick={() => onDraft(NO_EXCHANGE)}>
          Voltar
        </Button>
      </SheetStep>
    )
  }
  return <ReasonStep key="reason" {...props} outPlayerId={outPlayerId} />
}

function ReasonStep({
  outPlayerId,
  draft,
  onDraft,
  leaving,
  isInGoal,
  enteringFor,
  typesFor,
  isComingBack,
  isSaving,
  failure,
  onSubmit,
}: SubstitutionStepsProps & { outPlayerId: string }) {
  const settled = useSettled()
  const inPlayerId = isInGoal(outPlayerId) ? null : (draft.inPlayerId ?? null)
  const reason = inPlayerId === null ? "injury" : draft.reason
  const types = inPlayerId === null ? undefined : typesFor?.(outPlayerId, inPlayerId)
  const options = TYPES.filter(({ value }) => types?.includes(value))
  const type = options.find(({ value }) => value === draft.type) ?? options[0]
  const isTypeAsked = reason !== "injury" && !(inPlayerId !== null && isComingBack?.(inPlayerId))
  const lasting = reason === "injury" || !types ? "permanent" : type?.value
  const outName = nameAmong(leaving, outPlayerId)
  const inName = inPlayerId === null ? null : nameAmong(enteringFor(outPlayerId), inPlayerId)

  return (
    <SheetStep title="Substituir jogador" description={`Sai ${outName}${inName ? `, entra ${inName}` : ""}`}>
      <ChoiceField
        label="Motivo"
        options={inPlayerId === null ? REASONS.slice(0, 1) : REASONS}
        columns={2}
        value={reason}
        description={reason === "injury" ? `${outName} fica como lesionado daqui para a frente.` : undefined}
        onChange={(chosen) => onDraft({ ...draft, reason: chosen })}
        disabled={isSaving}
      />
      {isTypeAsked && type ? (
        <ChoiceField
          label="Tipo"
          options={options}
          value={type.value}
          description={type.description}
          onChange={(chosen) => onDraft({ ...draft, type: chosen })}
          disabled={isSaving}
        />
      ) : null}
      {failure}
      <SaveButton
        isSaving={isSaving}
        disabled={!lasting}
        onClick={settled(() => {
          if (lasting) onSubmit({ outPlayerId, inPlayerId, reason, type: lasting })
        })}
      >
        Substituir
      </SaveButton>
      <Button
        variant="ghost"
        disabled={isSaving}
        onClick={() => onDraft(isInGoal(outPlayerId) ? NO_EXCHANGE : { ...draft, inPlayerId: undefined })}
      >
        Voltar
      </Button>
    </SheetStep>
  )
}

type PickerProps = {
  label: string
  sections: readonly PickerSection[]
  searchable?: boolean
  onChoose: (playerId: string) => void
}

function Picker({ onChoose, ...props }: PickerProps) {
  const settled = useSettled()
  return <PlayerPicker emptyMessage="Não tem mais ninguém disponível." onChoose={settled(onChoose)} {...props} />
}
