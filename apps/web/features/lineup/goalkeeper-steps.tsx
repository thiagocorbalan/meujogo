import type { ReactNode } from "react"
import { ChoiceField } from "@meujogo/ui/components/mj/choice-field"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { PlayerPicker, type PickerSection } from "@meujogo/ui/components/mj/player-picker"
import { Button } from "@meujogo/ui/components/ui/button"
import type { GoalkeeperSlot } from "@meujogo/shared"
import { useSettled } from "../../lib/use-settled"
import { SheetStep } from "../forms/sheet-step"
import { isAmong, nameAmong } from "./who-comes-in"

/** One of the two goals of a match. */
export type GoalOption = {
  /** The side or the id of the team. */
  readonly key: string
  /** Inside a sentence. */
  readonly name: string
  readonly label: string
  readonly slot: GoalkeeperSlot
  /** Missing when the goal is empty. */
  readonly keeper?: { readonly id: string; readonly name: string }
}

export type GoalkeeperChange = {
  readonly goal: GoalOption
  readonly inPlayerId: string
  readonly replacementPlayerId?: string
}

export type GoalkeeperDraft = {
  readonly goalKey?: string
  /** Who was in the goal when the person chose it. */
  readonly keeper?: GoalOption["keeper"]
  readonly inPlayerId?: string
}

type GoalkeeperStepsProps = {
  draft: GoalkeeperDraft
  onDraft: (draft: GoalkeeperDraft) => void
  goals: readonly GoalOption[]
  candidatesFor: (goal: GoalOption) => readonly PickerSection[]
  /** Who can take the line when that player goes to the goal. `null` when there is no place in it. */
  replacementsFor: (goal: GoalOption, inPlayerId: string) => readonly PickerSection[] | null
  /** Whether the team can go on with one less in the line. */
  canPlayShort: boolean
  isSaving: boolean
  /** Why it was not saved. */
  failure?: ReactNode
  onSubmit: (change: GoalkeeperChange) => void
}

export type GoalkeeperStep = "goalkeeper" | "replacement"

/** Goes back by itself when who was chosen can no longer go to the goal, or leaves no place in the line. */
export function goalkeeperStepOf({
  draft: { goalKey, inPlayerId },
  goals,
  candidatesFor,
  replacementsFor,
}: Pick<GoalkeeperStepsProps, "draft" | "goals" | "candidatesFor" | "replacementsFor">): GoalkeeperStep {
  const goal = goals.find(({ key }) => key === goalKey)
  if (!goal || inPlayerId === undefined || !isAmong(candidatesFor(goal), inPlayerId)) return "goalkeeper"
  return replacementsFor(goal, inPlayerId) ? "replacement" : "goalkeeper"
}

/** Who the person saw in the goal is told to leave, and so does not go in, even out of it by now. */
function withoutKeeper(sections: readonly PickerSection[], keeper: GoalkeeperDraft["keeper"]): PickerSection[] {
  return sections.map((section) => ({ ...section, players: section.players.filter(({ id }) => id !== keeper?.id) }))
}

/** Which goal, who goes to it and, when the line has a place, who takes it. */
export function GoalkeeperSteps(props: GoalkeeperStepsProps) {
  const { draft, onDraft, goals, candidatesFor, replacementsFor, canPlayShort, isSaving, failure, onSubmit } = props
  const goal = goals.find(({ key }) => key === draft.goalKey)
  const settled = useSettled(`${draft.goalKey ?? ""} ${goalkeeperStepOf(props)}`)
  const { inPlayerId } = draft

  function submit(chosen: GoalOption, playerId: string, replacementPlayerId?: string): void {
    // Who the person saw there, even with somebody else in the goal by now.
    onSubmit({ goal: { ...chosen, keeper: draft.keeper }, inPlayerId: playerId, replacementPlayerId })
  }

  function choose(chosen: GoalOption, playerId: string): void {
    if (replacementsFor(chosen, playerId)) onDraft({ ...draft, inPlayerId: playerId })
    else submit(chosen, playerId)
  }

  // The keys mount each step again, and its title takes the focus.
  if (goal && inPlayerId !== undefined && goalkeeperStepOf(props) === "replacement") {
    const inName = nameAmong(candidatesFor(goal), inPlayerId)
    return (
      <SheetStep key="replacement" title="Quem entra na linha?" description={`${inName} vai para o gol`}>
        {failure}
        <PlayerPicker
          label="Quem entra na linha?"
          sections={replacementsFor(goal, inPlayerId) ?? []}
          emptyMessage="Não tem mais ninguém disponível."
          disabled={isSaving}
          onChoose={settled((replacementPlayerId) => submit(goal, inPlayerId, replacementPlayerId))}
        />
        {canPlayShort ? (
          <ListGroup>
            <ListRow
              height="auto"
              title="Ninguém"
              meta="O time fica com um a menos na linha."
              disabled={isSaving}
              onClick={settled(() => submit(goal, inPlayerId))}
            />
          </ListGroup>
        ) : null}
        <Button variant="ghost" disabled={isSaving} onClick={() => onDraft({ goalKey: goal.key, keeper: draft.keeper })}>
          Voltar
        </Button>
      </SheetStep>
    )
  }
  return (
    <SheetStep
      key="goalkeeper"
      title="Quem vai para o gol?"
      description={draft.keeper ? `Sai ${draft.keeper.name}` : undefined}
    >
      <ChoiceField
        label="Qual gol?"
        options={goals.map(({ key, label }) => ({ value: key, label }))}
        value={goal?.key}
        onChange={(goalKey) => onDraft({ goalKey, keeper: goals.find(({ key }) => key === goalKey)?.keeper })}
        disabled={isSaving}
      />
      {failure}
      {goal ? (
        <PlayerPicker
          key={goal.key}
          label="Quem vai para o gol?"
          sections={withoutKeeper(candidatesFor(goal), draft.keeper)}
          emptyMessage="Não tem mais ninguém disponível."
          disabled={isSaving}
          onChoose={settled((playerId) => choose(goal, playerId))}
        />
      ) : null}
    </SheetStep>
  )
}
