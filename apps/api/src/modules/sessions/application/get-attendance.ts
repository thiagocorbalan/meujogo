import { NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import { teamIdsOnField } from "../domain/match.js"
import { actorOf } from "./attendance-actor.js"
import {
  countAttendance,
  describeMine,
  findOpenSpots,
  listPlayers,
  type AttendanceCounter,
  type ListedPlayer,
  type MyAttendance,
  type OpenSpot,
} from "./attendance-view.js"
import { listOnField } from "./on-field.js"
import type { RosterReader } from "./ports/attendance-roster.js"
import type { MatchReader } from "./ports/match-store.js"
import type { SessionFinder } from "./ports/session-finder.js"
import type { SessionRef } from "./session-ref.js"

export interface AttendanceView {
  readonly players: readonly ListedPlayer[]
  readonly counter: AttendanceCounter
  readonly openSpots: readonly OpenSpot[]
  readonly me: MyAttendance | null
  readonly serverNow: Date
}

export class GetAttendance {
  constructor(
    private readonly sessions: SessionFinder,
    private readonly rosters: RosterReader,
    private readonly matches: MatchReader,
    private readonly now: () => Date
  ) {}

  async execute({
    userId,
    role,
    ...ref
  }: SessionRef & {
    readonly userId: string
    readonly role: GroupRole
  }): Promise<AttendanceView> {
    // Before the first read: whoever has two answers keeps the later one, which must not know less.
    const now = this.now()
    const session = await this.sessions.find(ref)
    if (!session) throw new NotFoundError()
    const roster = await this.rosters.read(ref)
    const matches = await this.matches.listMatches(ref)
    const playerIdsOnField = await listOnField(this.matches, ref, matches)
    return {
      players: listPlayers(roster),
      counter: countAttendance(roster, session),
      openSpots: findOpenSpots(roster, session, teamIdsOnField(matches)),
      me: describeMine(roster, session, {
        ...{ userId, actor: actorOf(role), now, playerIdsOnField },
      }),
      serverNow: now,
    }
  }
}
