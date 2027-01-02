import { rankSeason } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { ReadSnapshot } from "../../../kernel/read-snapshot.js"
import {
  isListed,
  type RankingFilter,
  type SeasonEligibility,
} from "../domain/season-eligibility.js"
import type { SeasonRef } from "../domain/season.js"
import type { SeasonHistory } from "./ports/season-history.js"
import type { SeasonReader } from "./ports/season-reader.js"
import type { SeasonSnapshotStore } from "./ports/season-snapshot-store.js"
import { standingsOf, type SeasonStanding } from "./season-line.js"
import { withPlayers, type SeasonNumbersReader } from "./season-numbers.js"

export interface SeasonRankingView {
  /** Best first. */
  readonly standings: readonly SeasonStanding[]
  /** `null` while the season is open. */
  readonly championIds: readonly string[] | null
}

export class GetSeasonRanking {
  constructor(
    private readonly snapshot: ReadSnapshot,
    private readonly seasons: Pick<SeasonReader, "findSeason">,
    private readonly numbers: SeasonNumbersReader,
    private readonly history: Pick<SeasonHistory, "listPlayers">,
    private readonly snapshots: Pick<SeasonSnapshotStore, "listSnapshots">,
    private readonly eligibility: SeasonEligibility
  ) {}

  execute({
    includeGuests,
    ...ref
  }: SeasonRef & RankingFilter): Promise<SeasonRankingView> {
    return this.snapshot.inSnapshot(async () => {
      const season = await this.seasons.findSeason(ref)
      if (!season) throw new NotFoundError()
      return season.status === "open"
        ? this.calculate(ref, { includeGuests })
        : this.readSaved(ref, { includeGuests })
    })
  }

  private async calculate(
    ref: SeasonRef,
    filter: RankingFilter
  ): Promise<SeasonRankingView> {
    const { lines } = await this.numbers.read(ref)
    return {
      standings: standingsOf(lines, filter, this.eligibility),
      championIds: null,
    }
  }

  private async readSaved(
    ref: SeasonRef,
    filter: RankingFilter
  ): Promise<SeasonRankingView> {
    const saved = withPlayers(
      await this.snapshots.listSnapshots(ref),
      await this.history.listPlayers(ref.groupId)
    )
    // Who had a place keeps it, whatever happened to the player after the closing.
    const listed = saved.filter(
      ({ position, player }) =>
        position !== null ||
        (player.type === "guest" && isListed(player, filter, this.eligibility))
    )
    return {
      standings: rankSeason(listed),
      championIds: saved
        .filter(({ isChampion }) => isChampion)
        .map(({ playerId }) => playerId),
    }
  }
}
