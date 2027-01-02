import { NotFoundError } from "../../../kernel/domain-error.js"
import { openingSeason } from "../../../kernel/opening-season.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { notStartedIdsOf, requireClosable } from "../domain/season-closing.js"
import type { SeasonEligibility } from "../domain/season-eligibility.js"
import type { Season, SeasonRef } from "../domain/season.js"
import type { SeasonReader } from "./ports/season-reader.js"
import type { SeasonSnapshotStore } from "./ports/season-snapshot-store.js"
import type { SeasonTurn } from "./ports/season-turn.js"
import { snapshotsOf } from "./season-line.js"
import type { SeasonNumbersReader } from "./season-numbers.js"

export interface SeasonToClose extends SeasonRef {
  readonly nextName: string
}

export class CloseSeason {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly turn: SeasonTurn,
    private readonly seasons: Pick<SeasonReader, "findSeason">,
    private readonly numbers: SeasonNumbersReader,
    private readonly snapshots: Pick<SeasonSnapshotStore, "saveSnapshots">,
    private readonly eligibility: SeasonEligibility,
    private readonly now: () => Date
  ) {}

  /** Answers the season that follows, also when this one is already closed. */
  execute({ nextName, ...ref }: SeasonToClose): Promise<Season> {
    return this.transactions.run(async () => {
      await this.turn.lockGroup(ref.groupId)
      const status = await this.turn.lockSeason(ref)
      if (status === null) throw new NotFoundError()
      if (status === "closed") return this.requireNext(ref)

      // A session that starts meanwhile would stay open in a closed season.
      const open = await this.turn.lockOpenSessions(ref)
      const season = await this.seasons.findSeason(ref)
      if (!season) throw new NotFoundError()
      requireClosable(season, open)

      const { lines } = await this.numbers.read(ref)
      await this.snapshots.saveSnapshots(
        ref,
        snapshotsOf(lines, this.eligibility)
      )
      const { startsOn } = openingSeason(this.now())
      await this.turn.closeSeason(ref, startsOn)
      const next = await this.turn.openSeason(ref.groupId, {
        name: nextName,
        startsOn,
      })
      await this.turn.moveSessions(ref, next.id, notStartedIdsOf(open))
      return next
    })
  }

  private async requireNext(ref: SeasonRef): Promise<Season> {
    const next = await this.turn.findNextSeason(ref)
    if (!next) throw new Error("Closed season without the next one")
    return next
  }
}
