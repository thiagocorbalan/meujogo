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
}

/** A team without a goalkeeper plays anyway, or somebody goes to the goal. */
export function EmptyGoalSheet({ goal, onLeaveEmpty, ...props }: EmptyGoalSheetProps) {
  // Stays on the way out.
  const [shown, setShown] = useState(goal)
  if (goal && goal !== shown) setShown(goal)

  return (
    <Sheet
      open={goal !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen && goal && !props.isSaving) onLeaveEmpty(goal)
      }}
    >
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0">
        {shown ? <GoalSteps key={shown.key} goal={shown} onLeaveEmpty={() => onLeaveEmpty(shown)} {...props} /> : null}
      </SheetContent>
    </Sheet>
  )
}

type Step = { name: "options" | "guest" | "fieldPlayer" } | { name: "replacement"; playerId: string }

type GoalStepsProps = Omit<EmptyGoalSheetProps, "goal" | "onLeaveEmpty"> & { goal: EmptyGoal; onLeaveEmpty: () => void }

function GoalSteps({ goal, session, failure, isSaving, onFill, onLeaveEmpty }: GoalStepsProps) {
  const [step, setStep] = useState<Step>({ name: "options" })
  const { slot, team, fallbacks } = goal
  const canSwap = fallbacks.fieldPlayerIds.length > 0 && fallbacks.replacementIds.length > 0

  if (step.name === "options") {
    return (
      <StepPanel
        key="options"
        title={`${team.name} está sem goleiro`}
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
              onClick={() => setStep({ name: "guest" })}
            />
          ) : null}
          {canSwap ? (
            <ListRow
              height="auto"
              title="Troca"
              meta="Um jogador de linha vai para o gol e alguém da espera entra no lugar dele."
              chevron
              onClick={() => setStep({ name: "fieldPlayer" })}
            />
          ) : null}
        </ListGroup>
      </StepPanel>
    )
  }

  const { title, ids, choose, back } = {
    guest: {
      title: "Quem vai para o gol?",
      ids: fallbacks.guestIds,
      choose: (playerId: string) => onFill({ slot, playerId }),
      back: "options" as const,
    },
    fieldPlayer: {
      title: "Quem vai para o gol?",
      ids: fallbacks.fieldPlayerIds,
      choose: (playerId: string) => setStep({ name: "replacement", playerId }),
      back: "options" as const,
    },
    replacement: {
      title: "Quem entra na linha?",
      ids: fallbacks.replacementIds,
      choose: (replacementPlayerId: string) => {
        if (step.name === "replacement") onFill({ slot, playerId: step.playerId, replacementPlayerId })
      },
      back: "fieldPlayer" as const,
    },
  }[step.name]

  return (
    <StepPanel key={step.name} title={title} description={team.name} failure={failure}>
      <PlayerPicker
        label={title}
        sections={sectionsOf(session, ids)}
        emptyMessage="Não tem mais ninguém disponível."
        onChoose={choose}
        disabled={isSaving}
      />
      <Button variant="ghost" disabled={isSaving} onClick={() => setStep({ name: back })}>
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
