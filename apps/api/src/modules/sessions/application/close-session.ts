import { NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requireClosable } from "../domain/closing.js"
import type { Session } from "../domain/session.js"
import type { RosterReader } from "./ports/attendance-roster.js"
import type { ClosingReader } from "./ports/closing-reader.js"
import type { MatchEventReader } from "./ports/match-event-store.js"
import type { MatchReader } from "./ports/match-store.js"
import type { PlayerRegistry } from "./ports/player-registry.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { SessionResultWriter } from "./ports/session-result-store.js"
import type { SessionRef } from "./session-ref.js"
import { playerIdsOf, resultOf, type SessionResult } from "./session-result.js"

export class CloseSession {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly matches: Pick<MatchReader, "listMatches">,
    private readonly closing: Pick<ClosingReader, "listStays">,
    private readonly registry: Pick<PlayerRegistry, "lockAll">,
    private readonly rosters: RosterReader,
    private readonly events: Pick<MatchEventReader, "listScoringEvents">,
    private readonly results: SessionResultWriter,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates
  ) {}

  /** One that is already closed stays as it was saved, whoever asks. */
  async execute({
    role,
    ...ref
  }: SessionRef & { readonly role: GroupRole }): Promise<Session> {
    const { session, hasChanged } = await this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      if (session.status === "closed") return { session, hasChanged: false }
      await this.save(ref, await this.calculate(ref, role, session))
      return {
        session: { ...session, status: "closed" } as const,
        hasChanged: true,
      }
    })
    if (hasChanged) this.updates.publish({ ...ref, changes: ["session"] })
    return session
  }

  private async calculate(
    ref: SessionRef,
    role: GroupRole,
    session: Session
  ): Promise<SessionResult> {
    const matches = await this.matches.listMatches(ref)
    requireClosable(role, session, matches)
    const stays = await this.closing.listStays(ref)
    // Before reading the ELO that the new one starts from.
    await this.registry.lockAll(ref.groupId, [...playerIdsOf(stays)])
    const { players, teams } = await this.rosters.read(ref)
    const events = await this.events.listScoringEvents(ref)
    const { config } = session
    return resultOf({ config, teams, players, matches, events, stays })
  }

  private async save(
    ref: SessionRef,
    { standings, elo }: SessionResult
  ): Promise<void> {
    await this.results.saveStandings(ref, standings)
    await this.results.saveElo(ref, elo)
    await this.results.applyElo(ref)
    await this.results.closeSession(ref, this.now())
  }
}
