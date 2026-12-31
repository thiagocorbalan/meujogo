import { useState, type ReactNode } from "react"
import type { PlayerIdentity, Session } from "@meujogo/shared"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { PlayerPicker, type PickerSection } from "@meujogo/ui/components/mj/player-picker"
import { Button } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent } from "@meujogo/ui/components/ui/sheet"
import { SheetStep } from "../forms/sheet-step"
import { pickerPlayer } from "../players/picker-player"
import type { EmptyGoal, GoalkeeperRequest, OpenGoal } from "./setup-draft"
import { SetupFailure } from "./setup-failure"

/** Without who can go to it, the team can only play like that. */
type AskedGoal = OpenGoal & Partial<Pick<EmptyGoal, "fallbacks">>

type EmptyGoalSheetProps = {
  /** Without one, the sheet is closed. */
  goal: AskedGoal | null
  session: Session
  failure: Error | null
  isSaving: boolean
  /** Missing where nobody can be put in the goal. */
  onFill?: (goalkeeper: GoalkeeperRequest) => void
  onLeaveEmpty: (goal: OpenGoal) => void
  /** Closed without an answer. */
  onDismiss: (goal: OpenGoal) => void
}

/** A team without a goalkeeper plays anyway, or somebody goes to the goal. */
export function EmptyGoalSheet({ goal, onLeaveEmpty, onDismiss, ...props }: EmptyGoalSheetProps) {
  // Stays on the way out.
  const [shown, setShown] = useState(goal)
  if (goal && goal !== shown) setShown(goal)

  return (
    <Sheet
      open={goal !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen && goal && !props.isSaving) onDismiss(goal)
      }}
    >
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0">
        {shown ? <GoalSteps key={shown.key} goal={shown} onLeaveEmpty={() => onLeaveEmpty(shown)} {...props} /> : null}
      </SheetContent>
    </Sheet>
  )
}

type Step = { name: "options" | "guest" | "fieldPlayer" } | { name: "replacement"; playerId: string }

type GoalStepsProps = Omit<EmptyGoalSheetProps, "goal" | "onLeaveEmpty" | "onDismiss"> & { goal: AskedGoal; onLeaveEmpty: () => void }

function GoalSteps({ goal: { slot, team, fallbacks }, onFill, onLeaveEmpty, ...props }: GoalStepsProps) {
  const [step, setStep] = useState<Step>({ name: "options" })
  const picking = { ...props, teamName: team.name }
  const { guestIds = [], fieldPlayerIds = [], replacementIds = [] } = (onFill && fallbacks) ?? {}

  // The keys mount each step again, and its title takes the focus.
  switch (step.name) {
    case "options":
      return (
        <OptionsStep
          key="options"
          teamName={team.name}
          hasGuests={guestIds.length > 0}
          canSwap={fieldPlayerIds.length > 0 && replacementIds.length > 0}
          failure={props.failure}
          onLeaveEmpty={onLeaveEmpty}
          onGuest={() => setStep({ name: "guest" })}
          onSwap={() => setStep({ name: "fieldPlayer" })}
        />
      )
    case "guest":
      return (
        <PickStep
          key="guest"
          {...picking}
          title="Quem vai para o gol?"
          ids={guestIds}
          onChoose={(playerId) => onFill?.({ slot, playerId })}
          onBack={() => setStep({ name: "options" })}
        />
      )
    case "fieldPlayer":
      return (
        <PickStep
          key="fieldPlayer"
          {...picking}
          title="Quem vai para o gol?"
          ids={fieldPlayerIds}
          onChoose={(playerId) => setStep({ name: "replacement", playerId })}
          onBack={() => setStep({ name: "options" })}
        />
      )
    case "replacement":
      return (
        <PickStep
          key="replacement"
          {...picking}
          title="Quem entra na linha?"
          ids={replacementIds}
          onChoose={(replacementPlayerId) => onFill?.({ slot, playerId: step.playerId, replacementPlayerId })}
          onBack={() => setStep({ name: "fieldPlayer" })}
        />
      )
  }
}

type OptionsStepProps = {
  teamName: string
  hasGuests: boolean
  canSwap: boolean
  failure: Error | null
  onLeaveEmpty: () => void
  onGuest: () => void
  onSwap: () => void
}

/** Only the ways out that somebody can take. */
function OptionsStep({ teamName, hasGuests, canSwap, failure, onLeaveEmpty, onGuest, onSwap }: OptionsStepProps) {
  return (
    <StepPanel
      title={`${teamName} está sem goleiro`}
      description={canSwap || hasGuests ? "Dá para jogar assim mesmo, ou pôr alguém no gol." : "Dá para jogar assim mesmo."}
      failure={failure}
    >
      <ListGroup>
        <ListRow height="auto" title="Jogar assim" meta="Ninguém fica registrado no gol." onClick={onLeaveEmpty} />
        {hasGuests ? (
          <ListRow
            height="auto"
            title="Goleiro convidado"
            meta="Alguém de um time que está esperando vai para o gol."
            chevron
            onClick={onGuest}
          />
        ) : null}
        {canSwap ? (
          <ListRow
            height="auto"
            title="Troca"
            meta="Um jogador de linha vai para o gol e alguém da espera entra no lugar dele."
            chevron
            onClick={onSwap}
          />
        ) : null}
      </ListGroup>
    </StepPanel>
  )
}

type PickStepProps = Pick<EmptyGoalSheetProps, "session" | "failure" | "isSaving"> & {
  title: string
  teamName: string
  ids: readonly string[]
  onChoose: (playerId: string) => void
  onBack: () => void
}

function PickStep({ title, teamName, session, ids, failure, isSaving, onChoose, onBack }: PickStepProps) {
  return (
    <StepPanel title={title} description={teamName} failure={failure}>
      <PlayerPicker
        label={title}
        sections={sectionsOf(session, ids)}
        emptyMessage="Não tem mais ninguém disponível."
        onChoose={onChoose}
        disabled={isSaving}
      />
      <Button variant="ghost" disabled={isSaving} onClick={onBack}>
        Voltar
      </Button>
    </StepPanel>
  )
}

type StepPanelProps = { title: string; description: string; failure: Error | null; children: ReactNode }

function StepPanel({ failure, children, ...step }: StepPanelProps) {
  return (
    <SheetStep {...step}>
      {failure ? <SetupFailure error={failure} /> : null}
      {children}
    </SheetStep>
  )
}

/** Of these players, the ones of each team and then the ones of the queue. */
function sectionsOf({ teams, queue }: Session, ids: readonly string[]): PickerSection[] {
  const among = (players: readonly PlayerIdentity[]) => players.filter(({ id }) => ids.includes(id)).map(pickerPlayer)
  return [
    ...teams.map(({ name, colorHex, players }) => ({ title: name, vestHex: colorHex, players: among(players) })),
    { title: "Na fila", players: among(queue) },
  ]
}
