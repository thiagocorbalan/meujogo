import {
  comparableVestName,
  type FieldSide,
  type GoalkeeperFallbacks,
  type GoalkeeperSlot,
  type MatchFormat,
  type PlayerIdentity,
  type SaveSetupRequest,
  type Session,
  type SessionTeam,
  type Setup,
  type VestColor,
} from "@meujogo/shared"
import { displayName } from "../players/player-names"
import { matchDurationOf } from "./match-duration"

export type DrawnSession = Session & { setup: Setup }

export type TeamVest = VestColor & { addToVenue: boolean }

export type GoalChoice = {
  player: PlayerIdentity
  /** Who takes the line in the place of a field player. */
  replacement: PlayerIdentity | null
}

export type MatchTeams = { teamAId: string | null; teamBId: string | null }

/** Holds only for the teams that it was chosen for: another draw starts the setup over. */
export type FormatChoice = { value: MatchFormat; teamIds: readonly string[] }

/** Only what the person changed: the rest follows the game, even when it changes behind the screen. */
export type SetupEdits = {
  /** By the id of the team. */
  vests: Readonly<Record<string, TeamVest>>
  /** By the key of the goal; `null` leaves it empty. */
  goals: Readonly<Record<string, GoalChoice | null>>
  match: MatchTeams | null
  /** The last match with both teams, which the goalkeepers of the sides are in place for. */
  placedMatch: MatchTeams | null
  format: FormatChoice | null
}

export type SetupTeam = { id: string; name: string; vest: VestColor }

export type SetupGoal = {
  /** The side or the id of the team. */
  key: string
  slot: GoalkeeperSlot
  /** Who defends it. Missing for a side until the match is chosen. */
  team: SetupTeam | undefined
  choice: GoalChoice | null
}

export type SetupFormat = {
  value: MatchFormat
  /** `null` while only the API can tell. */
  plannedMatches: number | null
  durationMin: number
}

export type SetupDraft = {
  teams: readonly SetupTeam[]
  /** None when the game has no goalkeepers. */
  goals: readonly SetupGoal[]
  match: MatchTeams
  /** `null` when there is nothing to choose. */
  format: SetupFormat | null
}

/** `firstMatch` is missing while a team is. */
export type SetupRequestDraft = Omit<SaveSetupRequest, "firstMatch"> & Partial<Pick<SaveSetupRequest, "firstMatch">>

export type GoalkeeperRequest = SaveSetupRequest["goalkeepers"][number]

export type SetupErrors = {
  vests: Readonly<Record<string, string>>
  goals: Readonly<Record<string, string>>
  /** Of the 1st match. */
  sides: Readonly<Partial<Record<FieldSide, string>>>
  /** Without a place on the screen. */
  other?: string
}

/** A goal that nobody defends. */
export type OpenGoal = { key: string; slot: GoalkeeperSlot; team: SessionTeam }

/** With who can go to it. */
export type EmptyGoal = OpenGoal & { fallbacks: GoalkeeperFallbacks }

export const NO_EDITS: SetupEdits = { vests: {}, goals: {}, match: null, placedMatch: null, format: null }

const TEAMS_OF_SINGLE_MATCH = 2
const SIDES: readonly FieldSide[] = ["a", "b"]
const { compare } = new Intl.Collator("pt-BR")

export function isDrawn(session: Session): session is DrawnSession {
  return session.status === "drawn" && session.setup !== null
}

/** What an admin chose for the court is for the game only once they cannot change the court. */
export function withoutVenueColors(edits: SetupEdits): SetupEdits {
  const vests = Object.entries(edits.vests).map(([teamId, vest]) => [teamId, { ...vest, addToVenue: false }])
  return { ...edits, vests: Object.fromEntries(vests) }
}

/** The name of the team that has each color chosen here for another one, by the id of the team that lost it. */
export function takenVests({ teams }: Session, { vests }: SetupEdits): Record<string, string> {
  const kept = standingVests(teams, vests)
  return Object.fromEntries(
    teams.flatMap(({ id }) => {
      const vest = vests[id]
      if (!vest || kept[id]) return []
      const owner = teams.find((other) => other.id !== id && isClash(vest, kept[other.id] ?? colorOf(other)))
      return owner ? [[id, teamWith(owner, kept[owner.id]).name]] : []
    })
  )
}

export function withoutTakenVests(session: Session, edits: SetupEdits): SetupEdits {
  const taken = takenVests(session, edits)
  return { ...edits, vests: Object.fromEntries(Object.entries(edits.vests).filter(([teamId]) => !(teamId in taken))) }
}

/** Whether the game, as it is now, empties a goal that was chosen here. */
export function losesGoal(before: DrawnSession, now: DrawnSession, edits: SetupEdits): boolean {
  const { goals } = draftOf(now, edits)
  return draftOf(before, edits).goals.some(
    ({ key, choice }) => choice && edits.goals[key] && !goals.some((goal) => goal.key === key && goal.choice)
  )
}

/**
 * Whether the edits would undo who another device put in a goal, or took from it, when the person did not choose that:
 * the goalkeeper moves, or has no place in the chosen match, or went along with the teams that were traded.
 */
export function undoesGoal(before: DrawnSession, now: DrawnSession, edits: SetupEdits): boolean {
  const [savedBefore, savedNow] = [savedChoices(before.setup), savedChoices(now.setup)]
  const placed = new Map(draftOf(now, edits).goals.map(({ key, choice }) => [key, choice]))
  const isTraded = before.config.goalkeeperMode === "fixed" && isTrade(edits.match, before.setup.firstMatch)
  return slotsOf(now).some((slot) => {
    const key = goalKeyOf(slot)
    const old = savedBefore.get(key)
    const saved = savedNow.get(key)
    if (isSameChoice(old, saved)) return false
    const copy = edits.goals[isTraded ? otherSide(key) : key]
    if (copy !== undefined) return isSameChoice(copy, old)
    return saved !== undefined && !isSameChoice(placed.get(key), saved)
  })
}

/** The same edits, or a copy without what was chosen for a team that left the game. */
export function standingEdits({ teams }: Session, edits: SetupEdits): SetupEdits {
  const inGame = (id: string | null) => teams.some((team) => team.id === id)
  const isStanding = (id: string | null) => id === null || inGame(id)
  const isStandingGoal = (key: string) => SIDES.some((side) => side === key) || inGame(key)
  const isStandingMatch = (match: MatchTeams | null) => !match || [match.teamAId, match.teamBId].every(isStanding)
  const isStandingFormat = !edits.format || (edits.format.teamIds.length === teams.length && edits.format.teamIds.every(inGame))
  if (
    isStandingFormat &&
    Object.keys(edits.vests).every(inGame) &&
    Object.keys(edits.goals).every(isStandingGoal) &&
    isStandingMatch(edits.match) &&
    isStandingMatch(edits.placedMatch)
  ) {
    return edits
  }
  return {
    vests: Object.fromEntries(Object.entries(edits.vests).filter(([teamId]) => inGame(teamId))),
    goals: Object.fromEntries(Object.entries(edits.goals).filter(([key]) => isStandingGoal(key))),
    match: isStandingMatch(edits.match) ? edits.match : null,
    placedMatch: isStandingMatch(edits.placedMatch) ? edits.placedMatch : null,
    format: isStandingFormat ? edits.format : null,
  }
}

export function draftOf(session: DrawnSession, edits: SetupEdits): SetupDraft {
  const vests = standingVests(session.teams, edits.vests)
  const teams = session.teams.map((team) => teamWith(team, vests[team.id]))
  const match = matchOf(session, edits)
  const choices = standingChoices(session, edits.goals, match)
  const goals = slotsOf(session).map((slot) => {
    const key = goalKeyOf(slot)
    const teamId = defenderId(slot, match)
    return { key, slot, team: teams.find(({ id }) => id === teamId), choice: choices.get(key) ?? null }
  })
  return { teams, goals, match, format: formatOf(session, edits) }
}

/** The saved one is not a change. */
export function chooseFormat({ matchFormat, teams }: Session, edits: SetupEdits, value: MatchFormat): SetupEdits {
  return { ...edits, format: value === matchFormat ? null : { value, teamIds: teams.map(({ id }) => id) } }
}

function formatOf({ teams, matchFormat, plannedMatches, config }: Session, edits: SetupEdits): SetupFormat | null {
  if (teams.length !== TEAMS_OF_SINGLE_MATCH) return null
  const value = edits.format?.value ?? matchFormat
  const durationMin = matchDurationOf(value, config)
  if (value === "single") return { value, plannedMatches: 1, durationMin }
  return { value, plannedMatches: matchFormat === "short" ? plannedMatches : null, durationMin }
}

export function changeVest(edits: SetupEdits, teamId: string, vest: TeamVest): SetupEdits {
  return { ...edits, vests: { ...edits.vests, [teamId]: vest } }
}

export function chooseGoalkeeper(edits: SetupEdits, key: string, choice: GoalChoice | null): SetupEdits {
  return { ...edits, goals: { ...edits.goals, [key]: choice } }
}

/** Trading the teams trades the goalkeepers too, because the side A is always of the Time A. */
export function chooseTeam(
  session: DrawnSession,
  edits: SetupEdits,
  side: FieldSide,
  teamId: string | null
): SetupEdits {
  const match = { ...matchOf(session, edits), [side === "a" ? "teamAId" : "teamBId"]: teamId }
  const placed = edits.placedMatch ?? session.setup.firstMatch
  if (!isComplete(match)) return { ...edits, match }
  const goals = isTrade(match, placed) && session.config.goalkeeperMode === "fixed" ? tradedGoals(session, edits) : edits.goals
  return { ...edits, match, placedMatch: match, goals }
}

/** What happened to the goalkeepers when the teams of the match changed. */
export function goalNews(before: SetupDraft, after: SetupDraft): string {
  const goalOf = ({ goals }: SetupDraft, playerId: string) =>
    goals.find(({ choice }) => choice?.player.id === playerId)?.key
  const moved = before.goals.filter(({ key, choice }) => choice && goalOf(after, choice.player.id) !== key)
  const emptied = moved.filter(({ choice }) => choice && goalOf(after, choice.player.id) === undefined)
  const names = emptied.flatMap(({ key }) => after.goals.find((goal) => goal.key === key)?.team?.name ?? [])
  if (names.length > 0) return `${names.join(" e ")} ${names.length === 1 ? "ficou" : "ficaram"} sem goleiro.`
  return moved.length > 0 ? "Os goleiros trocaram de lado com os times." : ""
}

/** Whoever can be in this goal now, by name. Includes who is already there. */
export function goalkeeperOptions({ setup, teams }: DrawnSession, { goals, match }: SetupDraft, key: string): GoalChoice[] {
  const goal = goals.find((one) => one.key === key)
  if (!goal) return []
  const current = goal.choice
  const others = new Set(goals.flatMap(({ key: other, choice }) => (other === key || !choice ? [] : [choice.player.id])))
  const saved = setup.goalkeepers.filter(
    ({ slot, isImprovised, ...choice }) =>
      !isImprovised || (isComplete(match) ? canStay(teams, goal.slot, choice, match) : goalKeyOf(slot) === key)
  )
  const choices: GoalChoice[] = [
    ...(current ? [current] : []),
    ...saved.map(({ player, replacement }) => ({ player, replacement })),
    ...setup.availableGoalkeepers.map((player) => ({ player, replacement: null })),
  ]
  const byId = new Map(choices.toReversed().map((choice) => [choice.player.id, choice]))
  return [...byId.values()]
    .filter(({ player }) => !others.has(player.id))
    .sort((one, other) => compare(displayName(one.player), displayName(other.player)))
}

export function requestOf(session: DrawnSession, edits: SetupEdits): SetupRequestDraft {
  const { goals, match, format } = draftOf(session, edits)
  const vests = Object.entries(standingVests(session.teams, edits.vests)).map(([teamId, vest]) => ({ teamId, ...vest }))
  return {
    vests: vests.toSorted((one, other) => positionOf(session, one.teamId) - positionOf(session, other.teamId)),
    goalkeepers: goals.flatMap(({ slot, choice }) => (choice ? [goalkeeperRequest(slot, choice)] : [])),
    ...(isComplete(match) ? { firstMatch: match } : {}),
    // Left out, it would put the saved one back to short.
    matchFormat: format?.value ?? "short",
  }
}

export function hasChanges(session: DrawnSession, edits: SetupEdits): boolean {
  const matchKey = ({ teamAId, teamBId }: MatchTeams) => JSON.stringify([teamAId, teamBId])
  return (
    JSON.stringify(requestOf(session, edits)) !== JSON.stringify(requestOf(session, NO_EDITS)) ||
    matchKey(matchOf(session, edits)) !== matchKey(matchOf(session, NO_EDITS))
  )
}

/** The goals of the saved 1st match without anybody, the one of the Time A first. */
export function missingInMatch({ teams, setup }: DrawnSession): EmptyGoal[] {
  const match = setup.firstMatch
  if (!match) return []
  return [match.teamAId, match.teamBId].flatMap((teamId) => {
    const team = teams.find(({ id }) => id === teamId)
    const missing = setup.missingGoalkeepers.find(({ slot }) => defenderId(slot, match) === teamId)
    return team && missing ? [{ ...missing, key: goalKeyOf(missing.slot), team }] : []
  })
}

export function teamsWithoutGoalkeeper({ goals, match }: SetupDraft): SetupTeam[] {
  return goals.flatMap(({ team, choice }) => (team && !choice && isPlaying(match, team.id) && isComplete(match) ? [team] : []))
}

export function waitingTeams({ teams, match }: SetupDraft): SetupTeam[] {
  return isComplete(match) ? teams.filter(({ id }) => !isPlaying(match, id)) : []
}

/** `fields` by the path in the body, as the API and the contract tell them. */
export function errorsByPlace(
  request: SetupRequestDraft,
  fields: Readonly<Record<string, string>>,
  chosen: MatchTeams
): SetupErrors {
  const vests: Record<string, string> = {}
  const goals: Record<string, string> = {}
  const sides: Partial<Record<FieldSide, string>> = {}
  let other: string | undefined
  for (const [path, text] of Object.entries(fields)) {
    const [field, position] = path.split(".")
    const teamId = field === "vests" ? request.vests[Number(position)]?.teamId : undefined
    const slot = field === "goalkeepers" ? request.goalkeepers[Number(position)]?.slot : undefined
    if (teamId) vests[teamId] ??= text
    else if (slot) goals[goalKeyOf(slot)] ??= text
    else if (field === "firstMatch") sides[sideOf(position, chosen)] ??= text
    else other ??= text
  }
  return { vests, goals, sides, ...(other === undefined ? {} : { other }) }
}

/** What is wrong with the match as a whole goes to the first side that misses a team. */
function sideOf(field: string | undefined, { teamAId }: MatchTeams): FieldSide {
  if (field === "teamAId") return "a"
  if (field === "teamBId") return "b"
  return teamAId === null ? "a" : "b"
}

/** Every team that a request names. */
export function teamIdsIn({ vests, goalkeepers, firstMatch }: SetupRequestDraft): string[] {
  return [
    ...vests.map(({ teamId }) => teamId),
    ...goalkeepers.flatMap(({ slot }) => ("teamId" in slot ? [slot.teamId] : [])),
    ...(firstMatch ? [firstMatch.teamAId, firstMatch.teamBId] : []),
  ]
}

export function goalKeyOf(slot: GoalkeeperSlot): string {
  return "side" in slot ? slot.side : slot.teamId
}

function slotsOf({ config, teams }: DrawnSession): GoalkeeperSlot[] {
  if (config.goalkeeperMode === "none") return []
  return config.goalkeeperMode === "fixed" ? SIDES.map((side) => ({ side })) : teams.map(({ id }) => ({ teamId: id }))
}

export function defenderId(slot: GoalkeeperSlot, { teamAId, teamBId }: MatchTeams): string | null {
  if ("teamId" in slot) return slot.teamId
  return slot.side === "a" ? teamAId : teamBId
}

/**
 * By the key of the goal. Who was improvised for another match is left out only while the teams are not the ones
 * of that match. Between the two taps of a trade nobody is, because the goalkeepers are still to go along.
 */
function standingChoices(
  session: DrawnSession,
  edited: SetupEdits["goals"],
  match: MatchTeams
): Map<string, GoalChoice> {
  const saved = savedChoices(session.setup)
  const standing = slotsOf(session).flatMap((slot) => {
    const key = goalKeyOf(slot)
    const choice = edited[key] === undefined ? saved.get(key) : edited[key]
    if (!choice || (isComplete(match) && !canStay(session.teams, slot, choice, match))) return []
    return [{ key, choice, isEdited: edited[key] !== undefined }]
  })
  const movedIds = new Set(standing.flatMap(({ choice, isEdited }) => (isEdited ? [choice.player.id] : [])))
  return new Map(
    standing.flatMap(({ key, choice, isEdited }) =>
      isEdited || !movedIds.has(choice.player.id) ? [[key, choice] as const] : []
    )
  )
}

/** Whoever has a team is in the goal for this match only: as a guest, or with somebody in their place in the line. */
function canStay(
  teams: readonly SessionTeam[],
  slot: GoalkeeperSlot,
  { player, replacement }: GoalChoice,
  match: MatchTeams
): boolean {
  const teamIdOf = ({ id }: PlayerIdentity) => teams.find(({ players }) => players.some((one) => one.id === id))?.id
  const teamId = teamIdOf(player)
  if (teamId === undefined) return true
  const defender = defenderId(slot, match)
  if (defender === null || !isPlaying(match, defender)) return false
  if (!isPlaying(match, teamId)) return replacement === null
  if (teamId !== defender || !replacement) return false
  const replacementTeamId = teamIdOf(replacement)
  return replacementTeamId === undefined || !isPlaying(match, replacementTeamId)
}

function savedChoices({ goalkeepers }: Setup): Map<string, GoalChoice> {
  return new Map(goalkeepers.map(({ slot, player, replacement }) => [goalKeyOf(slot), { player, replacement }]))
}

function goalkeeperRequest(slot: GoalkeeperSlot, { player, replacement }: GoalChoice): GoalkeeperRequest {
  return { slot, playerId: player.id, ...(replacement ? { replacementPlayerId: replacement.id } : {}) }
}

function isTrade(match: MatchTeams | null, placed: MatchTeams | null): boolean {
  return match !== null && placed !== null && match.teamAId === placed.teamBId && match.teamBId === placed.teamAId
}

function otherSide(side: string): string {
  return side === "a" ? "b" : "a"
}

function isSameChoice(one: GoalChoice | null | undefined, other: GoalChoice | null | undefined): boolean {
  return one?.player.id === other?.player.id && one?.replacement?.id === other?.replacement?.id
}

function tradedGoals(session: DrawnSession, edits: SetupEdits): SetupEdits["goals"] {
  const [a, b] = draftOf(session, edits).goals
  return { a: b?.choice ?? null, b: a?.choice ?? null }
}

/** Without a team that left the game. */
function matchOf({ teams, setup }: DrawnSession, edits: SetupEdits): MatchTeams {
  const { teamAId, teamBId } = edits.match ?? setup.firstMatch ?? { teamAId: null, teamBId: null }
  const inGame = (teamId: string | null) => (teams.some(({ id }) => id === teamId) ? teamId : null)
  return { teamAId: inGame(teamAId), teamBId: inGame(teamBId) }
}

function isComplete(match: MatchTeams): match is { teamAId: string; teamBId: string } {
  return match.teamAId !== null && match.teamBId !== null
}

function isPlaying({ teamAId, teamBId }: MatchTeams, teamId: string): boolean {
  return teamId === teamAId || teamId === teamBId
}

function teamWith({ id, name, colorName, colorHex }: SessionTeam, vest: VestColor | undefined): SetupTeam {
  return vest
    ? { id, name: `Time ${vest.name}`, vest: { name: vest.name, hex: vest.hex } }
    : { id, name, vest: { name: colorName, hex: colorHex } }
}

function positionOf({ teams }: Session, teamId: string): number {
  return teams.findIndex(({ id }) => id === teamId)
}

/** The changes that are still possible: not the ones of a color that another team got meanwhile. */
function standingVests(teams: readonly SessionTeam[], vests: SetupEdits["vests"]): Record<string, TeamVest> {
  const standing = teams.flatMap((team) => {
    const vest = vests[team.id]
    return vest && (vest.addToVenue || !isSameVest(vest, colorOf(team))) ? [{ team, vest }] : []
  })
  const kept = standing.filter(
    ({ vest }) => !teams.some((other) => !standing.some(({ team }) => team === other) && isClash(vest, colorOf(other)))
  )
  const result = Object.fromEntries(kept.map(({ team, vest }) => [team.id, vest]))
  // A team that goes back to its color can take the one that another change counted on.
  return kept.length === standing.length ? result : standingVests(teams, result)
}

function colorOf({ colorName, colorHex }: SessionTeam): VestColor {
  return { name: colorName, hex: colorHex }
}

function isSameVest(one: VestColor, other: VestColor): boolean {
  return one.name === other.name && one.hex === other.hex
}

function isClash(one: VestColor, other: VestColor): boolean {
  return one.hex === other.hex || comparableVestName(one.name) === comparableVestName(other.name)
}
