import {
  awaitsNextMatch,
  leftoverRotation,
  scoreOf,
  type FinishedMatch,
  type LeftoverMove,
  type LeftoverRotation,
  type LeftoverRotationInput,
} from "@meujogo/engines"
import { winnerOf, type MatchSummary } from "../domain/match.js"
import {
  stepOfRotation,
  stepWithoutNextMatch,
  type NextMatchStep,
} from "../domain/next-match.js"
import type { Session } from "../domain/session.js"
import { canTakeSpot } from "../domain/team-spots.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
} from "./ports/attendance-roster.js"
import type { MatchEventReader } from "./ports/match-event-store.js"
import type { MatchReader } from "./ports/match-store.js"
import type { RotationReader } from "./ports/rotation-store.js"
import type { SessionRef } from "./session-ref.js"
import { measureTeams, queueOf } from "./session-roster.js"

const NOTHING_TO_DO: LeftoverRotation = { status: "nothing_to_do" }

export interface BetweenMatches {
  readonly roster: Roster
  readonly matches: readonly MatchSummary[]
  readonly finished: readonly FinishedMatch[]
  readonly awaitsNextMatch: boolean
  readonly step: NextMatchStep | null
  readonly rotation: LeftoverRotation
  /** The last match was a draw, and the rotation was not applied. */
  readonly canChooseQueueTeam: boolean
  /** Of the last match, once its rotation was applied. */
  readonly moves: readonly LeftoverMove[]
}

/** Works out what is awaited from what was played, with the scores as they are now. */
export class BetweenMatchesReader {
  constructor(
    private readonly rosters: RosterReader,
    private readonly matches: MatchReader,
    private readonly events: MatchEventReader,
    private readonly rotations: RotationReader
  ) {}

  async read(ref: SessionRef, session: Session): Promise<BetweenMatches> {
    const matches = await this.matches.listMatches(ref)
    const ended = matches.filter(({ status }) => status === "finished")
    const roster = withoutTeamsAfter(ended.length, await this.rosters.read(ref))
    // After the matches: read before the end of one, its last goal would be missing.
    const events = await this.events.listScoringEvents(ref)
    // After the events: read before a correction to a draw, who stays would be missing.
    const choices = await this.matches.listMatches(ref)
    const choicesOf = (matchId: string) =>
      choices.find(({ id }) => id === matchId)
    const last = matches.at(-1)
    const moves = last
      ? await this.rotations.listMoves({ ...ref, matchId: last.id })
      : []

    const finished = ended.map((match) => ({
      teamAId: match.teamAId,
      teamBId: match.teamBId,
      winnerId: winnerOf(match, scoreOf(events.get(match.id) ?? [], match)),
      stayingTeamId: choicesOf(match.id)?.advancingTeamId ?? undefined,
    }))
    const lastMatch = finished.at(-1)
    const queueTeamId = last && choicesOf(last.id)?.queueTeamId
    const isAwaited = awaitsNextMatch({ ...session, matches })
    const isOpen = lastMatch !== undefined && moves.length === 0 && isAwaited
    const input = isOpen && rotationInputOf(session, roster, lastMatch)
    const rotation = input
      ? leftoverRotation({
          ...input,
          queueTeamId: queueTeamId ?? undefined,
        })
      : NOTHING_TO_DO
    return {
      roster,
      matches,
      finished,
      awaitsNextMatch: isAwaited,
      step: isAwaited
        ? stepOfRotation(rotation.status)
        : stepWithoutNextMatch(session, matches),
      rotation,
      canChooseQueueTeam:
        input && leftoverRotation(input).status === "queue_team_missing",
      moves,
    }
  }
}

/** Who enters a team by the queue now, in order. The others keep their place in it. */
export function enteringQueueOf(
  { players }: Roster,
  { config }: Pick<Session, "config">
): RosterPlayer[] {
  return queueOf(players).filter((player) => canTakeSpot(player, config))
}

function rotationInputOf(
  session: Session,
  roster: Roster,
  lastMatch: FinishedMatch
): LeftoverRotationInput {
  const { leftoverPolicy, fieldPlayersPerTeam } = session.config
  return {
    policy: leftoverPolicy,
    teams: measureTeams(roster),
    queue: enteringQueueOf(roster, session).map(({ id }) => id),
    playersPerTeam: fieldPlayersPerTeam,
    lastMatch,
  }
}

/** The roster is read after the matches, and may already have a team that they do not know. */
function withoutTeamsAfter(finishedMatches: number, roster: Roster): Roster {
  return {
    ...roster,
    teams: roster.teams.filter(
      ({ matchesBeforeCreation }) =>
        (matchesBeforeCreation ?? 0) <= finishedMatches
    ),
  }
}
