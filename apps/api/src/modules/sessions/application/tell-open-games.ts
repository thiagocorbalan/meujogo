import type { LiveSubject, LiveUpdates } from "../../../kernel/live-updates.js"
import type { OpenGames } from "../../../kernel/open-games.js"
import type { AfterCommit } from "../../../kernel/transaction-runner.js"
import type { VenueRef } from "../../../kernel/venue-vests.js"
import type { SessionStatus } from "../domain/session-status.js"
import type { OpenGame, OpenGamesReader } from "./ports/open-games-reader.js"

type SubjectsIn = (game: OpenGame) => readonly LiveSubject[]

export class TellOpenGames implements OpenGames {
  constructor(
    private readonly transactions: AfterCommit,
    private readonly games: OpenGamesReader,
    private readonly updates: LiveUpdates,
    private readonly reportFailure: (error: unknown) => void
  ) {}

  playersChanged(groupId: string): void {
    this.tell(groupId, ({ status }) => subjectsOfPlayers(status))
  }

  venueChanged({ groupId, venueId }: VenueRef): void {
    this.tell(groupId, (game) =>
      game.venueId === venueId ? subjectsOfVenue(game.status) : []
    )
  }

  private tell(groupId: string, subjectsIn: SubjectsIn): void {
    try {
      this.transactions.afterCommit(() => {
        this.publishTo(groupId, subjectsIn).catch(this.reportFailure)
      })
    } catch (error) {
      this.reportFailure(error)
    }
  }

  private async publishTo(
    groupId: string,
    subjectsIn: SubjectsIn
  ): Promise<void> {
    for (const game of await this.games.listOpen(groupId)) {
      const changes = subjectsIn(game)
      if (changes.length === 0) continue
      this.updates.publish({ groupId, sessionId: game.id, changes })
    }
  }
}

/** What shows the players of the group in an open game. */
export function subjectsOfPlayers(
  status: SessionStatus
): readonly LiveSubject[] {
  if (status === "preparing") return ["attendance"]
  return status === "in_progress"
    ? ["attendance", "teams", "match"]
    : ["attendance", "teams"]
}

/** The vests of the venue are only offered while the first match can be set up. */
function subjectsOfVenue(status: SessionStatus): readonly LiveSubject[] {
  return status === "drawn" ? ["session", "teams"] : ["session"]
}
