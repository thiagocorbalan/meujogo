import {
  onField,
  scoreOf,
  withinPlayedTime,
  type MatchEvent,
} from "@meujogo/engines"
import { fromFirstVisible } from "@meujogo/shared"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { playerNameFromAccount } from "../../../kernel/player-name.js"
import type { ReadSnapshot } from "../../../kernel/read-snapshot.js"
import { matchDurationOf } from "../domain/match-plan.js"
import { undoableEventIdOf } from "../domain/match-correction.js"
import {
  canReopen,
  lastFinishedAtOf,
  type Match,
  type MatchEnder,
  type MatchSummary,
  type Score,
} from "../domain/match.js"
import type { Session } from "../domain/session.js"
import { toClock } from "./match-clock.js"
import { reservedGoalkeepersOf } from "./match-squad.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
  RosterTeam,
} from "./ports/attendance-roster.js"
import type {
  MatchEventReader,
  StoredEvent,
} from "./ports/match-event-store.js"
import type {
  MatchReader,
  MatchRef,
  Participant,
  Participation,
} from "./ports/match-store.js"
import type { SessionFinder } from "./ports/session-finder.js"
import type { Setup, SetupReader } from "./ports/setup-store.js"

export interface TeamOnField extends RosterTeam {
  /** The goalkeeper first. */
  readonly players: readonly (RosterPlayer & Pick<Participant, "role">)[]
}

export interface MatchView extends Omit<Match, "endedBy"> {
  readonly endedBy: { readonly userId: string; readonly name: string } | null
  readonly teams: { readonly a: TeamOnField; readonly b: TeamOnField }
  readonly participations: readonly Participation[]
  /** Everyone in `participations` and `events`. */
  readonly people: readonly RosterPlayer[]
  readonly reservedGoalkeeperIds: readonly string[]
  /** In the order they were recorded, without the voided ones. */
  readonly events: readonly StoredEvent[]
  readonly voidedEventIds: readonly string[]
  /** From the tiebreak. */
  readonly canReopen: boolean
  /** For the account that reads. */
  readonly undoableEventId: string | null
  readonly score: Score
  readonly durationMin: number
  readonly lastFinishedAt: Date | null
  readonly serverNow: Date
}

interface StoredMatch {
  readonly session: Session
  readonly roster: Roster
  readonly saved: Setup | null
  readonly participations: readonly Participation[]
  readonly match: Match
  readonly events: readonly StoredEvent[]
  readonly matches: readonly MatchSummary[]
}

export class GetMatch {
  constructor(
    private readonly snapshot: ReadSnapshot,
    private readonly sessions: SessionFinder,
    private readonly rosters: RosterReader,
    private readonly setups: SetupReader,
    private readonly matches: MatchReader,
    private readonly events: MatchEventReader,
    private readonly now: () => Date
  ) {}

  async execute(ref: MatchRef, userId: string): Promise<MatchView> {
    // Before the first read: whoever has two answers keeps the later one, which must not know less.
    const serverNow = this.now()
    const stored = await this.snapshot.inSnapshot(() => this.read(ref))
    const { session, roster, saved, match } = stored
    const recorded = {
      stays: stored.participations,
      events: stored.events,
      clock: toClock(match),
    }
    const { stays: participations, events } = withinPlayedTime(recorded)
    const { teamAId, teamBId } = match
    const present = onField(recorded)
    const shown = events.filter(({ isVoided }) => !isVoided)
    return {
      ...match,
      endedBy: nameEnder(match.endedBy, roster),
      teams: {
        a: describeTeam(teamAId, present, roster),
        b: describeTeam(teamBId, present, roster),
      },
      participations,
      canReopen: canReopen(match, recorded.stays),
      people: peopleOf(participations, shown, roster),
      reservedGoalkeeperIds: reservedGoalkeepersOf(
        saved,
        roster,
        session.config,
        { teamAId, teamBId }
      ),
      events: shown,
      voidedEventIds: events
        .filter(({ isVoided }) => isVoided)
        .map(({ clientEventId }) => clientEventId),
      undoableEventId: undoableEventIdOf(match, recorded.events, userId),
      score: scoreOf(events, match),
      durationMin: matchDurationOf(session),
      lastFinishedAt: lastFinishedAtOf(stored.matches),
      serverNow,
    }
  }

  private async read(ref: MatchRef): Promise<StoredMatch> {
    const session = await this.sessions.find(ref)
    if (!session) throw new NotFoundError()
    const roster = await this.rosters.read(ref)
    const saved = await this.setups.readSetup(ref)
    const participations = await this.matches.listParticipations(ref)
    const match = await this.matches.findMatch(ref)
    if (!match) throw new NotFoundError()
    const events = await this.events.listEvents(ref)
    const matches = await this.matches.listMatches(ref)
    return {
      session,
      roster,
      saved,
      participations,
      match,
      events,
      matches,
    }
  }
}

/** The player of the account in the group or, without one, the account. */
function nameEnder(
  ender: MatchEnder | null,
  { players }: Roster
): MatchView["endedBy"] {
  if (!ender) return null
  const { userId, accountName } = ender
  const player = players.find((candidate) => candidate.userId === userId)
  const name = player
    ? (player.nickname ?? player.name)
    : playerNameFromAccount(fromFirstVisible(accountName))
  return name === null ? null : { userId, name }
}

function peopleOf(
  participations: readonly Participant[],
  events: readonly MatchEvent[],
  { players }: Roster
): RosterPlayer[] {
  const ids = new Set([
    ...participations.map(({ playerId }) => playerId),
    ...events.flatMap((event) => [
      event.playerId,
      event.relatedPlayerId,
      event.type === "goalkeeper_change" ? event.replacementPlayerId : null,
    ]),
  ])
  return players.filter(({ id }) => ids.has(id))
}

function describeTeam(
  teamId: string,
  participants: readonly Participant[],
  { players, teams }: Roster
): TeamOnField {
  const team = teams.find(({ id }) => id === teamId)
  if (!team) throw new Error("Match without its team")
  const roles = new Map(
    participants
      .filter((participant) => participant.teamId === teamId)
      .map(({ playerId, role }) => [playerId, role])
  )
  const present = players.flatMap((player) => {
    const role = roles.get(player.id)
    return role ? [{ ...player, role }] : []
  })
  return {
    ...team,
    players: [
      ...present.filter(({ role }) => role === "goalkeeper"),
      ...present.filter(({ role }) => role === "outfield"),
    ],
  }
}
