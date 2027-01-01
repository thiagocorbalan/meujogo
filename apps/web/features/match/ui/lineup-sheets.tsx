import { useState } from "react"
import { originOf, teamDefendedBy } from "@meujogo/engines"
import type { AttendancePlayer } from "@meujogo/shared"
import type { PickerSection } from "@meujogo/ui/components/mj/player-picker"
import { isOutOfService } from "../../../lib/api-client"
import { QuestionSheet } from "../../forms/question-sheet"
import { goalOptions } from "../../lineup/goal-options"
import { GoalkeeperSteps, goalkeeperStepOf, type GoalkeeperDraft, type GoalOption } from "../../lineup/goalkeeper-steps"
import { SquadPending } from "../../lineup/squad-pending"
import { NO_EXCHANGE, stepOf, SubstitutionSteps, type ChangeType, type Exchange } from "../../lineup/substitution-steps"
import { useSquadReading } from "../../lineup/use-squad-reading"
import { byOrigin, enteringSections, ownTeamSection, waitingSection, type TeamOfNight } from "../../lineup/who-comes-in"
import { pickerPlayer } from "../../players/picker-player"
import type { LineupIntent } from "../application/command-of"
import { isAccepted } from "../application/is-accepted"
import type { ReceivedMatch } from "../application/match-gateway"
import { teamOfPlayer, teamsOf } from "../application/on-field"
import { squadOf, type NightSquad } from "../../lineup/squad"
import type { MatchPlace } from "./match-queries"

type LineupSheetProps = {
  isOpen: boolean
  place: MatchPlace
  accountId: string
  /** As it is on the screen, with what has no answer yet. */
  match: ReceivedMatch
  /** Of the session. */
  teams: readonly TeamOfNight[]
  /** Missing until it is read. */
  squad: NightSquad | undefined
  /** Says whether it was recorded. When it was not, a notice tells why. */
  onChange: (intent: LineupIntent) => boolean
  onClose: () => void
  /** Takes the focus on the way out, because the menu that opened the sheet is gone. */
  finalFocus: () => HTMLElement | null
}

const NOBODY: NightSquad = { goalkeeperMode: "none", fieldPlayersPerTeam: 0, players: [] }

type SquadOptions = Pick<LineupSheetProps, "place" | "accountId" | "squad"> & {
  /** From then on the list stays as it is, so that nobody moves or goes away under the finger. */
  isChosen: boolean
  unsaved: string
}

/** As it came with the match until it is read again, unless the API refuses it. */
function useSquad({ place, accountId, squad: latest, isChosen, unsaved }: SquadOptions) {
  const reading = useSquadReading({ slug: place.slug, sessionId: place.sessionId, accountId, unsaved })
  const [shown, setShown] = useState(latest)
  if (shown !== latest && !(isChosen && shown)) setShown(latest)
  // Trying again takes the error away or brings another one, and the refusal holds until the list is read.
  const [isRefused, setIsRefused] = useState(false)
  const isRefusedNow = (reading.error !== null && !isOutOfService(reading.error)) || (isRefused && !reading.players)
  if (isRefused !== isRefusedNow) setIsRefused(isRefusedNow)
  return { reading, isRead: shown !== undefined && !isRefusedNow, squad: shown ?? NOBODY }
}

/** Mounted again each time that it opens. */
export function SubstitutionSheet({ place, accountId, squad: known, isOpen, match, teams, onChange, onClose, finalFocus }: LineupSheetProps) {
  const [draft, setDraft] = useState(NO_EXCHANGE)
  const isChosen = draft.outPlayerId !== undefined
  const { reading, isRead, squad } = useSquad({ place, accountId, squad: known, isChosen, unsaved: "Ninguém foi substituído." })
  const typesFor = (outPlayerId: string, inPlayerId: string): ChangeType[] =>
    (["temporary", "permanent"] as const).filter((type) =>
      isAccepted({ match, squad }, intentOf({ outPlayerId, inPlayerId, reason: "none", type }))
    )
  const steps = {
    draft,
    leaving: teamsOf(match).map(({ name, colorHex, players }) => ({
      title: name,
      vestHex: colorHex,
      players: players.map(pickerPlayer),
    })),
    isInGoal: (playerId: string) => isInGoal(match, playerId),
    enteringFor: (outPlayerId: string) =>
      enteringSections({ ...outsideOf(match, squad), teams }, isOffField(match)).map(({ players, ...section }) => ({
        ...section,
        players: players.filter(({ id, disabled }) => disabled || typesFor(outPlayerId, id).length > 0),
      })),
  }

  return (
    <QuestionSheet isOpen={isOpen} step={isRead ? stepOf(steps) : "pending"} onClose={onClose} finalFocus={finalFocus}>
      {isRead ? (
        <SubstitutionSteps
          {...steps}
          onDraft={setDraft}
          typesFor={typesFor}
          isComingBack={(playerId) => isOfTeamOnField(match, squad, playerId)}
          isSaving={false}
          onSubmit={(exchange) => {
            if (onChange(intentOf(exchange))) onClose()
            else setDraft(NO_EXCHANGE)
          }}
        />
      ) : (
        <SquadPending title="Substituir jogador" reading={reading} />
      )}
    </QuestionSheet>
  )
}

function intentOf({ outPlayerId, inPlayerId, reason, type }: Exchange): LineupIntent {
  if (inPlayerId === null) return { type: "injury", outPlayerId }
  if (reason === "injury") return { type: "injury", outPlayerId, inPlayerId }
  return { type: "substitution", outPlayerId, inPlayerId, reason, isTemporary: type === "temporary" }
}

/** Mounted again each time that it opens. */
export function GoalkeeperSheet({ place, accountId, squad: known, isOpen, match, teams, onChange, onClose, finalFocus }: LineupSheetProps) {
  const [draft, setDraft] = useState<GoalkeeperDraft>({})
  const isChosen = draft.goalKey !== undefined
  const { reading, isRead, squad } = useSquad({ place, accountId, squad: known, isChosen, unsaved: "O goleiro não mudou." })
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
    replacementsFor: (goal: GoalOption, inPlayerId: string) => {
      const players = accepted((playerId) => change(goal, inPlayerId, playerId))
      const hasPlace = players.length > 0 || !isOffField(match)({ id: inPlayerId })
      return hasPlace ? lineSections({ match, squad, teams }, players) : null
    },
  }

  return (
    <QuestionSheet
      isOpen={isOpen}
      step={isRead ? `${draft.goalKey ?? ""} ${goalkeeperStepOf(steps)}` : "pending"}
      onClose={onClose}
      finalFocus={finalFocus}
    >
      {isRead ? (
        <GoalkeeperSteps
          {...steps}
          onDraft={setDraft}
          canPlayShort
          isSaving={false}
          onSubmit={({ goal, inPlayerId, replacementPlayerId }) => {
            if (onChange(change(goal, inPlayerId, replacementPlayerId))) onClose()
            else setDraft({})
          }}
        />
      ) : (
        <SquadPending title="Trocar goleiro" reading={reading} />
      )}
    </QuestionSheet>
  )
}

function goalsOf(match: ReceivedMatch, { goalkeeperMode }: NightSquad): GoalOption[] {
  const field = fieldOf(match)
  const teams = teamsOf(match)
  return goalOptions({
    mode: goalkeeperMode,
    field,
    teams,
    keeperOf: (slot) =>
      teams.find(({ id }) => id === teamDefendedBy(slot, field))?.players.find(({ role }) => role === "goalkeeper"),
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
  const { team_on_field, queue, team } = byOrigin({ ...outsideOf(match, squad), teams, players })
  return [
    ownTeamSection(team_on_field),
    { title: "Na fila", players: queue.map(pickerPlayer) },
    waitingSection(team, teams),
  ]
}

function outsideOf(match: ReceivedMatch, squad: NightSquad) {
  return { squad: squadOf(squad, match), players: squad.players, field: fieldOf(match) }
}

function isOfTeamOnField(match: ReceivedMatch, squad: NightSquad, playerId: string): boolean {
  return originOf(squadOf(squad, match), playerId, fieldOf(match))?.from === "team_on_field"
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
