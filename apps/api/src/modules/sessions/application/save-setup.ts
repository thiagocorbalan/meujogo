import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import type { VenueVests, VestRefusal } from "../../../kernel/venue-vests.js"
import { InvalidSetupError } from "../domain/session-errors.js"
import { requireSetupOpen } from "../domain/session-status.js"
import type { Session } from "../domain/session.js"
import type { Roster, RosterReader } from "./ports/attendance-roster.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { Setup, SetupReader, SetupWriter } from "./ports/setup-store.js"
import type { SessionRef } from "./session-ref.js"
import { requireSetup } from "./setup-goalkeepers.js"
import { changeTeamVests, hasNewVest, type VestChange } from "./team-vests.js"

const VENUE_REFUSED_FIELDS: Readonly<
  Record<VestRefusal, "name" | "addToVenue">
> = {
  name_taken: "name",
  vest_set_full: "addToVenue",
}

export interface NewTeamVest extends VestChange {
  /** Also keeps the color as an extra of the venue. */
  readonly addToVenue: boolean
}

export interface SaveSetupOrder extends SessionRef, Setup {
  readonly role: GroupRole
  /** Only of the teams that change color. */
  readonly vests: readonly NewTeamVest[]
}

export class SaveSetup {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly rosters: RosterReader,
    private readonly writer: SetupWriter,
    private readonly venues: VenueVests,
    private readonly reader: SetupReader,
    private readonly updates: LiveUpdates
  ) {}

  async execute({
    role,
    vests,
    firstMatch,
    goalkeepers,
    ...ref
  }: SaveSetupOrder): Promise<Session> {
    const changesVenue = vests.some(({ addToVenue }) => addToVenue)
    if (changesVenue && !hasMinimumRole(role, "admin")) {
      throw new ForbiddenError()
    }
    const { session, hasChanged } = await this.transactions.run(async () => {
      if (changesVenue) await this.venues.lock(ref.groupId)
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      requireSetupOpen(session.status)
      const roster = await this.rosters.read(ref)
      const setup = { firstMatch, goalkeepers }
      requirePlayersOfGroup(setup, roster)
      const teamVests = changeTeamVests(roster.teams, vests)
      requireSetup(setup, roster, session.config)
      const saved = await this.reader.readSetup(ref)
      await this.writer.saveVests(ref, teamVests)
      await this.writer.saveSetup(ref, setup)
      await this.keepInVenue(ref.groupId, session.venue.id, vests)
      return {
        session,
        hasChanged:
          changesVenue ||
          hasNewVest(roster.teams, teamVests) ||
          !isSameSetup(saved, setup),
      }
    })
    if (hasChanged) this.updates.publish({ ...ref, changes: ["teams"] })
    return session
  }

  private async keepInVenue(
    groupId: string,
    venueId: string,
    vests: readonly NewTeamVest[]
  ): Promise<void> {
    for (const [index, { name, hex, addToVenue }] of vests.entries()) {
      if (!addToVenue) continue
      const refusal = await this.venues.addExtra(
        { groupId, venueId },
        { name, hex }
      )
      if (refusal) {
        throw new InvalidSetupError(
          `vests.${String(index)}.${VENUE_REFUSED_FIELDS[refusal]}`,
          refusal
        )
      }
    }
  }
}

function isSameSetup(saved: Setup | null, setup: Setup): boolean {
  return saved !== null && describeSetup(saved) === describeSetup(setup)
}

/** The goalkeepers have no order. */
function describeSetup({ firstMatch, goalkeepers }: Setup): string {
  const places = goalkeepers.map(({ slot, playerId, replacementId }) =>
    [
      "side" in slot ? slot.side : slot.teamId,
      playerId,
      replacementId ?? "",
    ].join(" ")
  )
  return [firstMatch.teamAId, firstMatch.teamBId, ...places.sort()].join()
}

/** The same answer to a player of another group and to one that does not exist. */
function requirePlayersOfGroup(
  { goalkeepers }: Setup,
  { players }: Roster
): void {
  const known = new Set(players.map(({ id }) => id))
  const isUnknown = (id: string | undefined) =>
    id !== undefined && !known.has(id)
  if (
    goalkeepers.some(
      ({ playerId, replacementId }) =>
        isUnknown(playerId) || isUnknown(replacementId)
    )
  ) {
    throw new NotFoundError()
  }
}
