import { originOf, squadMovesOf, type SquadMove } from "@meujogo/engines"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import {
  PlayerNotAvailableError,
  SecondGoalkeeperError,
} from "../domain/match-errors.js"
import { requireBetweenMatches } from "../domain/match.js"
import type { Session } from "../domain/session.js"
import type { LineupNews } from "./lineup-news.js"
import type { MatchGoalkeepers } from "./match-goalkeepers.js"
import { squadOf } from "./match-squad.js"
import type { Roster, RosterReader } from "./ports/attendance-roster.js"
import type { MatchReader } from "./ports/match-store.js"
import type { SessionRef } from "./session-ref.js"
import type { SquadLedger } from "./squad-ledger.js"
import type { SquadLock } from "./squad-lock.js"

export interface ExchangeBetweenMatches {
  readonly kind: "permanent" | "injury"
  readonly outPlayerId: string
  /** The team that the screen showed: whoever left it meanwhile is not moved again. */
  readonly teamId: string | null
  readonly inPlayerId?: string | undefined
}

/** There is no field, so only the teams and the queue change. */
export class SubstituteBetweenMatches {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly squads: SquadLock,
    private readonly rosters: RosterReader,
    private readonly matches: MatchReader,
    private readonly ledger: SquadLedger,
    private readonly goalkeepers: MatchGoalkeepers,
    private readonly now: () => Date,
    private readonly news: LineupNews
  ) {}

  async execute(
    { userId, ...ref }: SessionRef & { readonly userId: string },
    exchange: ExchangeBetweenMatches
  ): Promise<void> {
    const record = await this.transactions.run(async () => {
      const { session, notStarted } =
        exchange.kind === "injury"
          ? await this.squads.lockForInjury(ref)
          : await this.squads.lock(ref)
      requireBetweenMatches(session, await this.matches.listMatches(ref))
      const moves = movesOf(exchange, await this.rosters.read(ref), session)
      const made = await this.ledger.make({ ref, session, notStarted }, moves, {
        changedBy: userId,
        at: this.now(),
      })
      await this.goalkeepers.forget(
        ref,
        moves.map(({ playerId }) => playerId)
      )
      return made
    })
    this.news.squadChanged(ref, record)
  }
}

function movesOf(
  { kind, outPlayerId, teamId, inPlayerId }: ExchangeBetweenMatches,
  roster: Roster,
  { config }: Session
): SquadMove[] {
  const squad = squadOf(roster, config, [])
  const leaving = squad.players.find(({ playerId }) => playerId === outPlayerId)
  if (!leaving || leaving.teamId !== teamId) throw new PlayerNotAvailableError()
  if (teamId === null) {
    // Who waits in the queue answers in the attendance.
    const isGoalkeeper =
      originOf(squad, outPlayerId, null)?.from === "goalkeepers"
    const isInjury = kind === "injury" && inPlayerId === undefined
    if (!isGoalkeeper || !isInjury) throw new PlayerNotAvailableError()
    return [{ playerId: outPlayerId, to: "injured" }]
  }
  if (inPlayerId === undefined) {
    return squadMovesOf({ kind, teamId, leaving, entering: null })
  }
  const origin = originOf(squad, inPlayerId, null)
  if (origin?.from === "goalkeepers") throw new SecondGoalkeeperError()
  const isOfSameTeam = origin?.from === "team" && origin.teamId === teamId
  if (!origin || isOfSameTeam) throw new PlayerNotAvailableError()
  const entering = { playerId: inPlayerId, origin }
  return squadMovesOf({ kind, teamId, leaving, entering })
}
