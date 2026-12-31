import {
  canFormTeam,
  changeoverEnd,
  suggestNextMatch,
  type FieldTeams,
  type GoalkeeperSlot,
  type NextMatch,
} from "@meujogo/engines"
import { VEST_PALETTE, comparableVestName } from "@meujogo/shared"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import type { ReadSnapshot } from "../../../kernel/read-snapshot.js"
import { InvalidMatchRequestError } from "../domain/match-errors.js"
import { lastFinishedAtOf } from "../domain/match.js"
import { hasMatchToCome } from "../domain/new-team.js"
import type { NextMatchStep } from "../domain/next-match.js"
import type { Session } from "../domain/session.js"
import {
  nextFreeColor,
  type TeamColor,
  type VestColor,
} from "../domain/team-colors.js"
import {
  enteringQueueOf,
  type BetweenMatches,
  type BetweenMatchesReader,
} from "./between-matches.js"
import type { RosterPlayer, RosterTeam } from "./ports/attendance-roster.js"
import type { SessionFinder } from "./ports/session-finder.js"
import type { SetupReader } from "./ports/setup-store.js"
import type { VestSetReader } from "./ports/vest-set-reader.js"
import type { SessionRef } from "./session-ref.js"
import { queueOf, valueOf } from "./session-roster.js"
import { teamOutsideSession } from "./setup-goalkeepers.js"
import { describeGoals, type GoalsView } from "./setup-view.js"
import { coloredTeam } from "./team-vests.js"

export interface NextMatchView {
  readonly step: NextMatchStep | null
  readonly lastMatchId: string | null
  readonly suggestion: {
    readonly teamA: RosterTeam
    readonly teamB: RosterTeam
    readonly reason: NextMatch["reason"]
  } | null
  readonly waitingTeams: readonly RosterTeam[]
  readonly queue: readonly RosterPlayer[]
  readonly rotation: {
    readonly team: RosterTeam
    readonly canChangeTeam: boolean
    readonly entering: readonly RosterPlayer[]
    readonly leavingCount: number
    readonly canLeave: readonly RosterPlayer[]
  } | null
  /** Only for who can form it, also while a match is played. */
  readonly newTeam: {
    readonly position: number
    readonly vest: TeamColor
    readonly vestSet: readonly VestColor[]
    readonly players: readonly RosterPlayer[]
  } | null
  readonly missingGoalkeeperSlots: readonly GoalkeeperSlot[]
  /** Of the teams that were asked for or, without them, of the suggestion. */
  readonly goals: GoalsView | null
  readonly changeoverEndsAt: Date | null
  readonly serverNow: Date
}

export class GetNextMatch {
  constructor(
    private readonly snapshot: ReadSnapshot,
    private readonly sessions: SessionFinder,
    private readonly between: BetweenMatchesReader,
    private readonly setups: SetupReader,
    private readonly vests: VestSetReader,
    private readonly now: () => Date
  ) {}

  async execute({
    role,
    teams,
    ...ref
  }: SessionRef & {
    readonly role: GroupRole
    readonly teams?: FieldTeams | undefined
  }): Promise<NextMatchView> {
    // Before the first read: whoever has two answers keeps the later one, which must not know less.
    const serverNow = this.now()
    const read = await this.snapshot.inSnapshot(() =>
      this.read(ref, role, teams)
    )
    return { ...read, serverNow }
  }

  private async read(
    ref: SessionRef,
    role: GroupRole,
    asked: FieldTeams | undefined
  ): Promise<Omit<NextMatchView, "serverNow">> {
    const session = await this.sessions.find(ref)
    if (!session) throw new NotFoundError()
    const between = await this.between.read(ref, session)
    const { roster, matches, step } = between
    const goneTeam = asked && teamOutsideSession(asked, roster)
    if (goneTeam) throw new InvalidMatchRequestError(goneTeam)
    const next = between.awaitsNextMatch ? suggestionOf(session, between) : null
    const teamsById = byId(roster.teams)
    const saved = next && (await this.setups.readSetup(ref))
    const goalsOf = ({ teamAId, teamBId }: FieldTeams) =>
      describeGoals(
        {
          firstMatch: { teamAId, teamBId },
          goalkeepers: saved?.goalkeepers ?? [],
        },
        roster,
        session.config
      )
    return {
      step,
      lastMatchId: matches.at(-1)?.id ?? null,
      suggestion: next && {
        teamA: valueOf(teamsById, next.teamAId),
        teamB: valueOf(teamsById, next.teamBId),
        reason: next.reason,
      },
      waitingTeams:
        next?.waitingTeamIds.map((id) => valueOf(teamsById, id)) ?? [],
      queue: queueOf(roster.players),
      rotation: describeRotation(between),
      newTeam: hasMinimumRole(role, "moderator")
        ? await this.offerTeam(ref, session, between)
        : null,
      missingGoalkeeperSlots: next
        ? goalsOf(next).missingGoalkeepers.map(({ slot }) => slot)
        : [],
      goals: next && goalsOf(asked ?? next),
      changeoverEndsAt: next && changeoverEndOf(session, between),
    }
  }

  private async offerTeam(
    ref: SessionRef,
    session: Session,
    { roster, matches }: BetweenMatches
  ): Promise<NextMatchView["newTeam"]> {
    const { fieldPlayersPerTeam, maxTeams } = session.config
    const { teams } = roster
    const queue = enteringQueueOf(roster, session)
    const isOffered =
      hasMatchToCome({
        session,
        matchCount: matches.length,
        teamCount: teams.length,
        queuedPlayers: queue.length,
      }) &&
      canFormTeam({
        queuedPlayers: queue.length,
        playersPerTeam: fieldPlayersPerTeam,
        teamCount: teams.length,
        maxTeams,
      })
    if (!isOffered) return null
    const vestSet = await this.vests.readVestSet(ref)
    const vest = nextFreeColor({
      vestSet,
      palette: VEST_PALETTE,
      teams: teams.map(coloredTeam),
      comparableName: comparableVestName,
    })
    return (
      vest && {
        position: teams.length + 1,
        vest,
        vestSet,
        players: queue.slice(0, fieldPlayersPerTeam),
      }
    )
  }
}

function suggestionOf(
  { config }: Session,
  { roster, finished }: BetweenMatches
): NextMatch {
  return suggestNextMatch({
    mode: config.rotationMode,
    teams: roster.teams.map(({ id, matchesBeforeCreation }) => ({
      id,
      matchesBeforeCreation: matchesBeforeCreation ?? 0,
    })),
    matches: finished,
  })
}

function describeRotation({
  roster: { players, teams },
  rotation,
  canChooseQueueTeam,
}: BetweenMatches): NextMatchView["rotation"] {
  if (rotation.status !== "ready") return null
  const { teamId, enteringPlayerIds, leavingCount } = rotation
  const playersById = byId(players)
  return {
    team: valueOf(byId(teams), teamId),
    canChangeTeam: canChooseQueueTeam,
    entering: enteringPlayerIds.map((id) => valueOf(playersById, id)),
    leavingCount,
    canLeave: players.filter((player) => player.teamId === teamId),
  }
}

function changeoverEndOf(
  { config: { changeoverEnabled, changeoverMin } }: Session,
  { matches }: BetweenMatches
): Date | null {
  const lastFinishedAt = lastFinishedAtOf(matches)
  if (!changeoverEnabled || !lastFinishedAt) return null
  return new Date(
    changeoverEnd({ lastFinishedAt: lastFinishedAt.getTime(), changeoverMin })
  )
}

function byId<Item extends { readonly id: string }>(
  items: readonly Item[]
): Map<string, Item> {
  return new Map(items.map((item) => [item.id, item]))
}
