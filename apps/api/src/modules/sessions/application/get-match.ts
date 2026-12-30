import { playedSeconds, scoreOf } from "@meujogo/engines"
import { fromFirstVisible } from "@meujogo/shared"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { playerNameFromAccount } from "../../../kernel/player-name.js"
import { undoableEventIdOf } from "../domain/match-correction.js"
import {
  lastFinishedAtOf,
  type Match,
  type MatchEnder,
  type Score,
} from "../domain/match.js"
import { toClock } from "./match-clock.js"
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

export interface TeamOnField extends RosterTeam {
  /** The goalkeeper first. */
  readonly players: readonly (RosterPlayer & Pick<Participant, "role">)[]
}

export interface MatchView extends Omit<Match, "endedBy"> {
  readonly endedBy: { readonly userId: string; readonly name: string } | null
  readonly teams: { readonly a: TeamOnField; readonly b: TeamOnField }
  /** In the order they were recorded, without the voided ones. */
  readonly events: readonly StoredEvent[]
  readonly voidedEventIds: readonly string[]
  /** For the account that reads. */
  readonly undoableEventId: string | null
  readonly score: Score
  readonly durationMin: number
  readonly lastFinishedAt: Date | null
  readonly serverNow: Date
}

export class GetMatch {
  constructor(
    private readonly sessions: SessionFinder,
    private readonly rosters: RosterReader,
    private readonly matches: MatchReader,
    private readonly events: MatchEventReader,
    private readonly now: () => Date
  ) {}

  async execute(ref: MatchRef, userId: string): Promise<MatchView> {
    // Before the first read: whoever has two answers keeps the later one, which must not know less.
    const serverNow = this.now()
    const session = await this.sessions.find(ref)
    if (!session) throw new NotFoundError()
    const roster = await this.rosters.read(ref)
    // Before the match: read after its end, nobody would be on the field of a running one.
    const participations = await this.matches.listParticipations(ref)
    const match = await this.matches.findMatch(ref)
    if (!match) throw new NotFoundError()
    // After the match: read before its end, the last goal would be missing from an ended one.
    const events = await this.events.listEvents(ref)
    const lastFinishedAt = lastFinishedAtOf(await this.matches.listMatches(ref))

    const present = onField(participations, match)
    return {
      ...match,
      endedBy: nameEnder(match.endedBy, roster),
      teams: {
        a: describeTeam(match.teamAId, present, roster),
        b: describeTeam(match.teamBId, present, roster),
      },
      events: events.filter(({ isVoided }) => !isVoided),
      voidedEventIds: events
        .filter(({ isVoided }) => isVoided)
        .map(({ clientEventId }) => clientEventId),
      undoableEventId: undoableEventIdOf(match, events, userId),
      score: scoreOf(events, match),
      durationMin: session.config.matchDurationMin,
      lastFinishedAt,
      serverNow,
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

/** Who is on the field now or, in a match that is over, was there at the end. */
function onField(
  participations: readonly Participation[],
  match: Match
): Participation[] {
  const { endedAt } = match
  const endS = endedAt && playedSeconds(toClock(match), endedAt.getTime())
  return participations.filter(
    ({ leftAtS }) => leftAtS === null || (endS !== null && leftAtS >= endS)
  )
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
