import { useState, type ReactNode } from "react"
import { goalkeeperSlots, teamDefendedBy } from "@meujogo/engines"
import type { AttendancePlayer } from "@meujogo/shared"
import type { PickerSection } from "@meujogo/ui/components/mj/player-picker"
import { GoalkeeperSteps, goalkeeperStepOf, type GoalkeeperDraft, type GoalOption } from "../../lineup/goalkeeper-steps"
import { SquadPending } from "../../lineup/squad-pending"
import { NO_EXCHANGE, stepOf, SubstitutionSteps, type ChangeType, type Exchange } from "../../lineup/substitution-steps"
import { useSquadReading } from "../../lineup/use-squad-reading"
import { byOrigin, enteringSections, waitingSection, type TeamOfNight } from "../../lineup/who-comes-in"
import { pickerPlayer } from "../../players/picker-player"
import { displayName } from "../../players/player-names"
import type { LineupIntent } from "../application/command-of"
import { isAccepted } from "../application/is-accepted"
import type { ReceivedMatch } from "../application/match-gateway"
import { teamOfPlayer, teamsOf } from "../application/on-field"
import { squadOf, type NightSquad } from "../application/squad"
import type { MatchPlace } from "./match-queries"
import { QuestionSheet } from "../../forms/question-sheet"
import { goalNameOf } from "./match-texts"

type LineupSheetProps = {
  isOpen: boolean
  place: MatchPlace
  email: string
  /** As it is on the screen, with what has no answer yet. */
  match: ReceivedMatch
  /** Of the session. */
  teams: readonly TeamOfNight[]
  /** Missing until it is read. */
  squad: NightSquad | undefined
  onChange: (intent: LineupIntent) => void
  onClose: () => void
  /** Takes the focus on the way out, because the menu that opened the sheet is gone. */
  finalFocus: () => HTMLElement | null
}

/** Mounted again each time that it opens. */
export function SubstitutionSheet({ squad, ...props }: LineupSheetProps) {
  const reading = useReading(props, "Ninguém foi substituído.")
  if (!squad || !reading.isRead) {
    return <Pending {...props} title="Substituir jogador" reading={reading} />
  }
  return <Substitution {...props} squad={squad} />
}

/** Mounted again each time that it opens. */
export function GoalkeeperSheet({ squad, ...props }: LineupSheetProps) {
  const reading = useReading(props, "O goleiro não mudou.")
  if (!squad || !reading.isRead) return <Pending {...props} title="Trocar goleiro" reading={reading} />
  return <GoalkeeperChange {...props} squad={squad} />
}

function useReading({ place, email }: Pick<LineupSheetProps, "place" | "email">, unsaved: string) {
  return useSquadReading({ slug: place.slug, sessionId: place.sessionId, email, unsaved })
}

type PendingProps = Pick<LineupSheetProps, "isOpen" | "onClose" | "finalFocus"> & {
  title: string
  reading: ReturnType<typeof useSquadReading>
}

function Pending({ isOpen, onClose, finalFocus, ...pending }: PendingProps): ReactNode {
  return (
    <QuestionSheet isOpen={isOpen} step="pending" onClose={onClose} finalFocus={finalFocus}>
      <SquadPending {...pending} />
    </QuestionSheet>
  )
}

type ReadSheetProps = Omit<LineupSheetProps, "squad" | "place" | "email"> & { squad: NightSquad }

function Substitution({ isOpen, match, teams, squad, onChange, onClose, finalFocus }: ReadSheetProps) {
  const [draft, setDraft] = useState(NO_EXCHANGE)
  const steps = {
    draft,
    leaving: teamsOf(match).map(({ name, colorHex, players }) => ({
      title: name,
      vestHex: colorHex,
      players: players.map(pickerPlayer),
    })),
    isInGoal: (playerId: string) => isInGoal(match, playerId),
    enteringFor: () => enteringSections({ ...outsideOf(match, squad), teams }, isOffField(match)),
  }
  const typesFor = (outPlayerId: string, inPlayerId: string): ChangeType[] =>
    (["temporary", "permanent"] as const).filter((type) =>
      isAccepted({ match, squad }, intentOf({ outPlayerId, inPlayerId, reason: "none", type }))
    )

  return (
    <QuestionSheet isOpen={isOpen} step={stepOf(steps)} onClose={onClose} finalFocus={finalFocus}>
      <SubstitutionSteps
        {...steps}
        onDraft={setDraft}
        typesFor={typesFor}
        isSaving={false}
        onSubmit={(exchange) => {
          // The sheet can still be tapped on its way out.
          if (!isOpen) return
          onChange(intentOf(exchange))
          onClose()
        }}
      />
    </QuestionSheet>
  )
}

function intentOf({ outPlayerId, inPlayerId, reason, type }: Exchange): LineupIntent {
  if (inPlayerId === null) return { type: "injury", outPlayerId }
  if (reason === "injury") return { type: "injury", outPlayerId, inPlayerId }
  return { type: "substitution", outPlayerId, inPlayerId, reason, isTemporary: type === "temporary" }
}

function GoalkeeperChange({ isOpen, match, teams, squad, onChange, onClose, finalFocus }: ReadSheetProps) {
  const [draft, setDraft] = useState<GoalkeeperDraft>({})
  const change = (goal: GoalOption, inPlayerId: string, replacementPlayerId?: string): LineupIntent => ({
    type: "goalkeeper_change",
    slot: goal.slot,
    outPlayerId: goal.keeper?.id,
    inPlayerId,
    replacementPlayerId,
  })
  const accepted = (intentFor: (playerId: string) => LineupIntent) =>
    squad.players.filter(({ id }) => isAccepted({ match, squad }, intentFor(id)))
  const steps = {
    draft,
    goals: goalsOf(match, squad),
    candidatesFor: (goal: GoalOption) =>
      goalSections({ match, squad, teams }, accepted((playerId) => change(goal, playerId))),
    replacementsFor: (goal: GoalOption, inPlayerId: string) =>
      isOffField(match)({ id: inPlayerId })
        ? null
        : lineSections({ match, squad, teams }, accepted((playerId) => change(goal, inPlayerId, playerId))),
  }

  return (
    <QuestionSheet
      isOpen={isOpen}
      step={`${draft.goalKey ?? ""} ${goalkeeperStepOf(steps)}`}
      onClose={onClose}
      finalFocus={finalFocus}
    >
      <GoalkeeperSteps
        {...steps}
        onDraft={setDraft}
        canPlayShort
        isSaving={false}
        onSubmit={({ goal, inPlayerId, replacementPlayerId }) => {
          // The sheet can still be tapped on its way out.
          if (!isOpen) return
          onChange(change(goal, inPlayerId, replacementPlayerId))
          onClose()
        }}
      />
    </QuestionSheet>
  )
}

function goalsOf(match: ReceivedMatch, { goalkeeperMode }: NightSquad): GoalOption[] {
  const field = fieldOf(match)
  return goalkeeperSlots(goalkeeperMode, [field.teamAId, field.teamBId]).map((slot) => {
    const team = teamsOf(match).find(({ id }) => id === teamDefendedBy(slot, field))
    const keeper = team?.players.find(({ role }) => role === "goalkeeper")
    const name = goalNameOf(match, { slot })
    return {
      key: "side" in slot ? slot.side : slot.teamId,
      label: "side" in slot ? `Lado ${slot.side.toUpperCase()}` : name,
      slot,
      keeper: keeper && { id: keeper.id, name: displayName(keeper) },
    }
  })
}

type Night = { match: ReceivedMatch; squad: NightSquad; teams: readonly TeamOfNight[] }

function goalSections({ match, squad, teams }: Night, players: readonly AttendancePlayer[]): PickerSection[] {
  const isOut = isOffField(match)
  const { goalkeepers, team } = byOrigin({ ...outsideOf(match, squad), teams, players: players.filter(isOut) })
  return [
    { title: "Goleiros", players: goalkeepers.map(pickerPlayer) },
    waitingSection(team, teams),
    { title: "Linha em campo", players: players.filter((player) => !isOut(player)).map(pickerPlayer) },
  ]
}

function lineSections({ match, squad, teams }: Night, players: readonly AttendancePlayer[]): PickerSection[] {
  const isOut = isOffField(match)
  const { queue, team } = byOrigin({ ...outsideOf(match, squad), teams, players: players.filter(isOut) })
  const fromGoal = players.filter((player) => !isOut(player))
  return [
    ...fromGoal.map((player) => {
      const own = teamOfPlayer(match, player.id)
      return { title: own?.name ?? "Goleiros", vestHex: own?.colorHex, players: [pickerPlayer(player)] }
    }),
    { title: "Na fila", players: queue.map(pickerPlayer) },
    waitingSection(team, teams),
  ]
}

function outsideOf(match: ReceivedMatch, squad: NightSquad) {
  return { squad: squadOf(squad, match), players: squad.players, field: fieldOf(match) }
}

function fieldOf({ teams: { a, b } }: ReceivedMatch) {
  return { teamAId: a.id, teamBId: b.id }
}

function isOffField(match: ReceivedMatch) {
  return ({ id }: Pick<AttendancePlayer, "id">) => teamOfPlayer(match, id) === undefined
}

function isInGoal(match: ReceivedMatch, playerId: string): boolean {
  return teamOfPlayer(match, playerId)?.players.find(({ id }) => id === playerId)?.role === "goalkeeper"
}
