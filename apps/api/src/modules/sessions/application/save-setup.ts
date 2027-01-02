import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { OpenGames } from "../../../kernel/open-games.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import type { VenueVests, VestRefusal } from "../../../kernel/venue-vests.js"
import { planMatches, requireTeamsFor } from "../domain/match-plan.js"
import { InvalidSetupError } from "../domain/session-errors.js"
import { requireSetupOpen } from "../domain/session-status.js"
import type { MatchFormat, Session } from "../domain/session.js"
import type { Roster, RosterReader } from "./ports/attendance-roster.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { Setup, SetupReader, SetupWriter } from "./ports/setup-store.js"
import type { SessionRef } from "./session-ref.js"
import { requireSetup } from "./setup-goalkeepers.js"
import { isSameSetup } from "./same-setup.js"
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
  readonly matchFormat: MatchFormat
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
    private readonly updates: LiveUpdates,
    private readonly openGames: OpenGames
  ) {}

  async execute({
    role,
    matchFormat,
    vests,
    firstMatch,
    goalkeepers,
    ...ref
  }: SaveSetupOrder): Promise<Session> {
    const changesVenue = vests.some(({ addToVenue }) => addToVenue)
    if (changesVenue && !hasMinimumRole(role, "admin")) {
      throw new ForbiddenError()
    }
    const { session, isVenueChanged, isNewFormat, hasChanged } =
      await this.transactions.run(async () => {
        if (changesVenue) await this.venues.lock(ref.groupId)
        const session = await this.sessions.lock(ref)
        if (!session) throw new NotFoundError()
        requireSetupOpen(session.status)
        const roster = await this.rosters.read(ref)
        const setup = { firstMatch, goalkeepers }
        requirePlayersOfGroup(setup, roster)
        requireTeamsFor(matchFormat, roster.teams.length)
        const teamVests = changeTeamVests(roster.teams, vests)
        requireSetup(setup, roster, session.config)
        const saved = await this.reader.readSetup(ref)
        await this.writer.saveVests(ref, teamVests)
        const plan = planMatches(matchFormat, session.config)
        await this.writer.saveSetup(ref, setup)
        await this.writer.savePlan(ref, plan)
        const isVenueChanged = await this.keepInVenue(
          ref.groupId,
          session.venue.id,
          vests
        )
        const isNewFormat = matchFormat !== session.matchFormat
        return {
          session: { ...session, ...plan },
          isVenueChanged,
          isNewFormat,
          hasChanged:
            isNewFormat ||
            hasNewVest(roster.teams, teamVests) ||
            saved === null ||
            !isSameSetup(saved, setup),
        }
      })
    if (isVenueChanged) {
      // This game is one of the open games of the venue.
      this.openGames.venueChanged({
        groupId: ref.groupId,
        venueId: session.venue.id,
      })
    } else if (hasChanged) {
      this.updates.publish({
        ...ref,
        changes: isNewFormat ? ["session", "teams"] : ["teams"],
      })
    }
    return session
  }

  /** Whether the venue got a color that it did not have. */
  private async keepInVenue(
    groupId: string,
    venueId: string,
    vests: readonly NewTeamVest[]
  ): Promise<boolean> {
    let isChanged = false
    for (const [index, { name, hex, addToVenue }] of vests.entries()) {
      if (!addToVenue) continue
      const addition = await this.venues.addExtra(
        { groupId, venueId },
        { name, hex }
      )
      if (addition === "added") isChanged = true
      else if (addition !== "kept") {
        throw new InvalidSetupError(
          `vests.${String(index)}.${VENUE_REFUSED_FIELDS[addition]}`,
          addition
        )
      }
    }
    return isChanged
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
