import { MAX_VESTS } from "@meujogo/shared"
import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import type { VenueVests, VestRefusal } from "../../../kernel/venue-vests.js"
import { InvalidSetupError } from "../domain/session-errors.js"
import { requireSetupOpen } from "../domain/session-status.js"
import type { Session } from "../domain/session.js"
import type { Roster, RosterReader } from "./ports/attendance-roster.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { Setup, SetupWriter } from "./ports/setup-store.js"
import type { SessionRef } from "./session-ref.js"
import { requireSetup } from "./setup-goalkeepers.js"
import { changeTeamVests, type VestChange } from "./team-vests.js"

const VENUE_REFUSALS: Readonly<
  Record<VestRefusal, readonly [field: string, text: string]>
> = {
  name_taken: ["name", "A quadra já tem uma cor com esse nome."],
  vest_set_full: [
    "addToVenue",
    `A quadra já tem ${String(MAX_VESTS)} cores, o máximo.`,
  ],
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
    private readonly venues: VenueVests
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
    return this.transactions.run(async () => {
      if (changesVenue) await this.venues.lock(ref.groupId)
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      requireSetupOpen(session.status)
      const roster = await this.rosters.read(ref)
      const setup = { firstMatch, goalkeepers }
      requirePlayersOfGroup(setup, roster)
      const teamVests = changeTeamVests(roster.teams, vests)
      requireSetup(setup, roster, session.config)
      await this.writer.saveVests(ref, teamVests)
      await this.writer.saveSetup(ref, setup)
      await this.keepInVenue(ref.groupId, session.venue.id, vests)
      return session
    })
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
        const [field, text] = VENUE_REFUSALS[refusal]
        throw new InvalidSetupError(`vests.${String(index)}.${field}`, text)
      }
    }
  }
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
