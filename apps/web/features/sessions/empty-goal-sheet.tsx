import { useEffect, useRef, useState, type ReactNode } from "react"
import type { PlayerIdentity, Session } from "@meujogo/shared"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { PlayerPicker, type PickerSection } from "@meujogo/ui/components/mj/player-picker"
import { Button } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { displayName } from "../players/player-names"
import type { EmptyGoal, GoalkeeperRequest } from "./setup-draft"
import { SetupFailure } from "./setup-failure"

type EmptyGoalSheetProps = {
  /** Without one, the sheet is closed. */
  goal: EmptyGoal | null
  session: Session
  failure: Error | null
  isSaving: boolean
  onFill: (goalkeeper: GoalkeeperRequest) => void
  onLeaveEmpty: (goal: EmptyGoal) => void
  /** Closed without an answer. */
  onDismiss: (goal: EmptyGoal) => void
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

type GoalStepsProps = Omit<EmptyGoalSheetProps, "goal" | "onLeaveEmpty" | "onDismiss"> & { goal: EmptyGoal; onLeaveEmpty: () => void }

function GoalSteps({ goal: { slot, team, fallbacks }, onFill, onLeaveEmpty, ...props }: GoalStepsProps) {
  const [step, setStep] = useState<Step>({ name: "options" })
  const picking = { ...props, teamName: team.name }

  // The keys mount each step again, and its title takes the focus.
  switch (step.name) {
    case "options":
      return (
        <OptionsStep
          key="options"
          teamName={team.name}
          fallbacks={fallbacks}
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
          ids={fallbacks.guestIds}
          onChoose={(playerId) => onFill({ slot, playerId })}
          onBack={() => setStep({ name: "options" })}
        />
      )
    case "fieldPlayer":
      return (
        <PickStep
          key="fieldPlayer"
          {...picking}
          title="Quem vai para o gol?"
          ids={fallbacks.fieldPlayerIds}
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
          ids={fallbacks.replacementIds}
          onChoose={(replacementPlayerId) => onFill({ slot, playerId: step.playerId, replacementPlayerId })}
          onBack={() => setStep({ name: "fieldPlayer" })}
        />
      )
  }
}

type OptionsStepProps = Pick<EmptyGoal, "fallbacks"> & {
  teamName: string
  failure: Error | null
  onLeaveEmpty: () => void
  onGuest: () => void
  onSwap: () => void
}

/** Only the ways out that somebody can take. */
function OptionsStep({ teamName, fallbacks, failure, onLeaveEmpty, onGuest, onSwap }: OptionsStepProps) {
  const canSwap = fallbacks.fieldPlayerIds.length > 0 && fallbacks.replacementIds.length > 0
  return (
    <StepPanel
      title={`${teamName} está sem goleiro`}
      description="Dá para jogar assim mesmo, ou pôr alguém no gol."
      failure={failure}
    >
      <ListGroup>
        <ListRow height="auto" title="Jogar assim" meta="Ninguém fica registrado no gol." onClick={onLeaveEmpty} />
        {fallbacks.guestIds.length > 0 ? (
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

function StepPanel({ title, description, failure, children }: StepPanelProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    // The row that led here left with the last step.
    if (document.activeElement === document.body) titleRef.current?.focus()
  }, [])

  return (
    <>
      <SheetHeader className="pr-14">
        <SheetTitle ref={titleRef} tabIndex={-1} className="wrap-anywhere outline-none">
          {title}
        </SheetTitle>
        <SheetDescription className="wrap-anywhere">{description}</SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {failure ? <SetupFailure error={failure} /> : null}
        {children}
      </div>
    </>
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

function pickerPlayer(player: PlayerIdentity): PickerSection["players"][number] {
  const name = displayName(player)
  return {
    id: player.id,
    name,
    fullName: player.name,
    initials: initialsOf(name),
    photo: player.avatarUrl ?? undefined,
  }
}
