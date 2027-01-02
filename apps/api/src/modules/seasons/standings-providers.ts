import type { Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { READ_SNAPSHOT, type ReadSnapshot } from "../../kernel/read-snapshot.js"
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from "../../kernel/transaction-runner.js"
import { CloseSeason } from "./application/close-season.js"
import { GetSeasonRanking } from "./application/get-season-ranking.js"
import {
  SEASON_HISTORY,
  type SeasonHistory,
} from "./application/ports/season-history.js"
import {
  SEASON_READER,
  type SeasonReader,
} from "./application/ports/season-reader.js"
import {
  SEASON_SNAPSHOT_STORE,
  type SeasonSnapshotStore,
} from "./application/ports/season-snapshot-store.js"
import {
  SEASON_TURN,
  type SeasonTurn,
} from "./application/ports/season-turn.js"
import { PreviewSeasonClosing } from "./application/preview-season-closing.js"
import { SeasonNumbersReader } from "./application/season-numbers.js"
import {
  SEASON_ELIGIBILITY,
  type SeasonEligibility,
} from "./domain/season-eligibility.js"
import { DrizzleSeasonHistory } from "./infrastructure/drizzle-season-history.js"
import { DrizzleSeasonSnapshots } from "./infrastructure/drizzle-season-snapshots.js"
import { DrizzleSeasonTurn } from "./infrastructure/drizzle-season-turn.js"
import { SeasonTransactionRunner } from "./infrastructure/season-transaction-runner.js"

const now = () => new Date()

/** Needs `SEASON_ELIGIBILITY` from who uses it. */
export const standingsProviders: Provider[] = [
  {
    provide: SeasonTransactionRunner,
    inject: [TRANSACTION_RUNNER, DATABASE],
    useFactory: (transactions: TransactionRunner, db: Database) =>
      new SeasonTransactionRunner(transactions, db),
  },
  {
    provide: SEASON_TURN,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSeasonTurn(db),
  },
  {
    provide: SEASON_HISTORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSeasonHistory(db),
  },
  {
    provide: SEASON_SNAPSHOT_STORE,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSeasonSnapshots(db),
  },
  {
    provide: SeasonNumbersReader,
    inject: [SEASON_HISTORY],
    useFactory: (history: SeasonHistory) => new SeasonNumbersReader(history),
  },
  {
    provide: GetSeasonRanking,
    inject: [
      READ_SNAPSHOT,
      SEASON_READER,
      SeasonNumbersReader,
      SEASON_HISTORY,
      SEASON_SNAPSHOT_STORE,
      SEASON_ELIGIBILITY,
    ],
    useFactory: (
      snapshot: ReadSnapshot,
      seasons: SeasonReader,
      numbers: SeasonNumbersReader,
      history: SeasonHistory,
      snapshots: SeasonSnapshotStore,
      eligibility: SeasonEligibility
    ) =>
      new GetSeasonRanking(
        snapshot,
        seasons,
        numbers,
        history,
        snapshots,
        eligibility
      ),
  },
  {
    provide: PreviewSeasonClosing,
    inject: [
      READ_SNAPSHOT,
      SEASON_READER,
      SeasonNumbersReader,
      SEASON_ELIGIBILITY,
    ],
    useFactory: (
      snapshot: ReadSnapshot,
      seasons: SeasonReader,
      numbers: SeasonNumbersReader,
      eligibility: SeasonEligibility
    ) => new PreviewSeasonClosing(snapshot, seasons, numbers, eligibility, now),
  },
  {
    provide: CloseSeason,
    inject: [
      SeasonTransactionRunner,
      SEASON_TURN,
      SEASON_READER,
      SeasonNumbersReader,
      SEASON_SNAPSHOT_STORE,
      SEASON_ELIGIBILITY,
    ],
    useFactory: (
      transactions: TransactionRunner,
      turn: SeasonTurn,
      seasons: SeasonReader,
      numbers: SeasonNumbersReader,
      snapshots: SeasonSnapshotStore,
      eligibility: SeasonEligibility
    ) =>
      new CloseSeason(
        transactions,
        turn,
        seasons,
        numbers,
        snapshots,
        eligibility,
        now
      ),
  },
]
