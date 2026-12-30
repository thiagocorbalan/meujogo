import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { VenueArchivedError } from "../../../kernel/venue-archived.error.js"
import { aroundTheDayOf } from "../domain/game-day.js"
import { countPlannedMatches } from "../domain/planned-matches.js"
import {
  requireStartAllowed,
  type RequestedStart,
} from "../domain/scheduling.js"
import type { Session, SessionVenue } from "../domain/session.js"
import type { SessionScheduler } from "./ports/session-scheduler.js"

export interface CreateSessionInput extends RequestedStart {
  readonly groupId: string
  readonly venueId: string
}

export class CreateSession {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly scheduler: SessionScheduler,
    private readonly updates: LiveUpdates
  ) {}

  async execute(input: CreateSessionInput): Promise<Session> {
    const { groupId, venueId, startsAt } = input
    const created = await this.transactions.run(async () => {
      const config = await this.scheduler.lockConfig(groupId)
      await this.requireStartAllowed(input)
      const venue = await this.requireActiveVenue(groupId, venueId)
      const session = {
        startsAt,
        status: "preparing",
        plannedMatches: countPlannedMatches(config),
        config,
      } as const
      const id = await this.scheduler.create(groupId, { ...session, venueId })
      return { ...session, id, venue }
    })
    this.updates.publish({
      groupId,
      sessionId: created.id,
      changes: ["session"],
    })
    return created
  }

  private async requireStartAllowed(input: CreateSessionInput): Promise<void> {
    const { groupId, startsAt } = input
    requireStartAllowed(input, {
      isAnyInProgress: await this.scheduler.hasInProgress(groupId),
      nearby: await this.scheduler.listBetween(
        groupId,
        aroundTheDayOf(startsAt)
      ),
    })
  }

  private async requireActiveVenue(
    groupId: string,
    venueId: string
  ): Promise<SessionVenue> {
    const found = await this.scheduler.findVenue(groupId, venueId)
    if (!found) throw new NotFoundError()
    const { isArchived, ...venue } = found
    if (isArchived) throw new VenueArchivedError()
    return venue
  }
}
