import { sumGoals } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { ReadSnapshot } from "../../../kernel/read-snapshot.js"
import {
  closingBlockOf,
  notStartedIdsOf,
  suggestedNameOf,
  type ClosingBlock,
} from "../domain/season-closing.js"
import type { SeasonEligibility } from "../domain/season-eligibility.js"
import { SeasonAlreadyClosedError } from "../domain/season-errors.js"
import type { SeasonRef } from "../domain/season.js"
import type { SeasonReader } from "./ports/season-reader.js"
import {
  championsOf,
  topScorersOf,
  type SeasonStanding,
  type TopScorer,
} from "./season-line.js"
import type { SeasonNumbersReader } from "./season-numbers.js"

export interface SeasonClosingPreviewView {
  readonly champions: readonly SeasonStanding[]
  readonly topScorers: readonly TopScorer[]
  readonly sessions: number
  readonly matches: number
  readonly goals: number
  readonly movingSessions: number
  readonly suggestedName: string
  readonly blockedBy: ClosingBlock | null
}

export class PreviewSeasonClosing {
  constructor(
    private readonly snapshot: ReadSnapshot,
    private readonly seasons: Pick<
      SeasonReader,
      "findSeason" | "listOpenSessions"
    >,
    private readonly numbers: SeasonNumbersReader,
    private readonly eligibility: SeasonEligibility,
    private readonly now: () => Date
  ) {}

  execute(ref: SeasonRef): Promise<SeasonClosingPreviewView> {
    return this.snapshot.inSnapshot(async () => {
      const season = await this.seasons.findSeason(ref)
      if (!season) throw new NotFoundError()
      if (season.status === "closed") throw new SeasonAlreadyClosedError()
      const open = await this.seasons.listOpenSessions(ref)
      const { matches, lines } = await this.numbers.read(ref)
      return {
        champions: championsOf(lines, this.eligibility),
        topScorers: topScorersOf(matches, lines, this.eligibility),
        sessions: season.closedSessions,
        matches: matches.length,
        goals: sumGoals(
          matches.flatMap(({ goalsA, goalsB }) => [goalsA, goalsB])
        ),
        movingSessions: notStartedIdsOf(open).length,
        suggestedName: suggestedNameOf(season.name, this.now()),
        blockedBy: closingBlockOf(season, open),
      }
    })
  }
}
