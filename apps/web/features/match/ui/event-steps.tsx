import type { ReactNode } from "react"
import type { Match } from "@meujogo/shared"
import { AssistPicker } from "@meujogo/ui/components/mj/assist-picker"
import { ChoiceField } from "@meujogo/ui/components/mj/choice-field"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { Button } from "@meujogo/ui/components/ui/button"
import { useSettled } from "../../../lib/use-settled"
import { SheetStep } from "../../forms/sheet-step"
import { pickerPlayer } from "../../players/picker-player"
import { draftAssistants, withAuthor, type EventDraft, type EventKind } from "../application/event-draft"
import { teamOfPlayer, teamsOf } from "../application/on-field"
import { FieldPlayerPicker } from "./field-player-picker"
import { playerNameIn } from "./match-texts"

export type EventStep = "form" | "author" | "assist"

type KindChoice = { label: string; options: readonly { value: EventKind; label: string }[] }

export const GOAL_CHOICE: KindChoice = {
  label: "Tipo",
  options: [
    { value: "goal", label: "Gol" },
    { value: "penalty_goal", label: "Gol de pênalti" },
    { value: "own_goal", label: "Gol contra" },
  ],
}

export const PENALTY_CHOICE: KindChoice = {
  label: "Deu o quê?",
  options: [
    { value: "penalty_goal", label: "Gol" },
    { value: "saved", label: "Defendido" },
    { value: "off_target", label: "Pra fora" },
  ],
}

type EventStepsProps = {
  title: string
  description?: string
  match: Match
  assistsEnabled: boolean
  choice: KindChoice
  step: EventStep
  onStep: (step: EventStep) => void
  /** Without one, nobody was chosen yet. */
  draft: EventDraft | null
  onDraft: (draft: EventDraft) => void
  isSaving: boolean
  /** Below the fields, with what sends them. */
  children: ReactNode
}

/** The form of an event, and the steps that choose who did it and who assisted. */
export function EventSteps({ title, description, match, step, onStep, draft, onDraft, children, ...form }: EventStepsProps) {
  function choose(chosen: EventDraft): void {
    onDraft(chosen)
    onStep("form")
  }

  if (step === "author" || !draft) {
    return (
      <SheetStep key="author" title={draft ? "Autor" : title} description={draft ? description : "Autor"}>
        <FieldPlayerPicker
          label="Autor"
          teams={teamsOf(match)}
          onChoose={(playerId) =>
            choose(draft ? withAuthor(match, draft, playerId) : { kind: "goal", playerId, assistPlayerId: null })
          }
        />
        {draft ? <BackButton onBack={() => onStep("form")} /> : null}
      </SheetStep>
    )
  }
  if (step === "assist") {
    return (
      <AssistStep
        key="assist"
        match={match}
        draft={draft}
        onChoose={(assistPlayerId) => choose({ ...draft, assistPlayerId })}
        onBack={() => onStep("form")}
      />
    )
  }
  return (
    <SheetStep key="form" title={title} description={description}>
      <EventFields match={match} draft={draft} onDraft={onDraft} onStep={onStep} {...form} />
      {children}
    </SheetStep>
  )
}

type EventFieldsProps = Pick<EventStepsProps, "match" | "assistsEnabled" | "choice" | "onStep" | "onDraft" | "isSaving"> & {
  draft: EventDraft
}

function EventFields({ match, assistsEnabled, choice, draft, onDraft, onStep, isSaving }: EventFieldsProps) {
  const { kind, playerId, assistPlayerId } = draft
  return (
    <>
      <ChoiceField
        {...choice}
        value={kind}
        onChange={(chosen) => onDraft({ ...draft, kind: chosen })}
        disabled={isSaving}
      />
      <ListGroup>
        <ListRow
          height="auto"
          title="Autor"
          meta={playerNameIn(match, playerId)}
          chevron
          disabled={isSaving}
          onClick={() => onStep("author")}
        />
        {assistsEnabled && kind === "goal" ? (
          <ListRow
            height="auto"
            title="Assistência"
            meta={assistPlayerId === null ? NO_ASSIST : playerNameIn(match, assistPlayerId)}
            chevron
            disabled={isSaving}
            onClick={() => onStep("assist")}
          />
        ) : null}
      </ListGroup>
    </>
  )
}

const NO_ASSIST = "Sem assistência"

type AssistStepProps = {
  match: Match
  draft: EventDraft
  onChoose: (assistPlayerId: string | null) => void
  onBack: () => void
}

function AssistStep({ match, draft, onChoose, onBack }: AssistStepProps) {
  const settled = useSettled()
  const team = teamOfPlayer(match, draft.playerId)
  const mates = draftAssistants(match, draft)
  return (
    <SheetStep title="Assistência de?" description={playerNameIn(match, draft.playerId)}>
      <AssistPicker
        team={
          team && mates.length > 0
            ? { title: team.name, vestHex: team.colorHex, players: mates.map(pickerPlayer) }
            : undefined
        }
        onChoose={settled(onChoose)}
        onSkip={settled(() => onChoose(null))}
      />
      <BackButton onBack={onBack} />
    </SheetStep>
  )
}

function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <Button variant="ghost" onClick={onBack}>
      Voltar
    </Button>
  )
}
