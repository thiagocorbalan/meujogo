import { Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { READ_SNAPSHOT, type ReadSnapshot } from "../../kernel/read-snapshot.js"
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from "../../kernel/transaction-runner.js"
import { CloseSeason } from "./application/close-season.js"
import { GetHallOfFame } from "./application/get-hall-of-fame.js"
import { GetSeasonRanking } from "./application/get-season-ranking.js"
import { ListSeasons } from "./application/list-seasons.js"
import {
  HALL_OF_FAME_READER,
  type HallOfFameReader,
} from "./application/ports/hall-of-fame-reader.js"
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
import { DrizzleHallOfFame } from "./infrastructure/drizzle-hall-of-fame.js"
import { DrizzleSeasonHistory } from "./infrastructure/drizzle-season-history.js"
import { DrizzleSeasonReader } from "./infrastructure/drizzle-season-reader.js"
import { DrizzleSeasonSnapshots } from "./infrastructure/drizzle-season-snapshots.js"
import { DrizzleSeasonTurn } from "./infrastructure/drizzle-season-turn.js"
import { SeasonTransactionRunner } from "./infrastructure/season-transaction-runner.js"
import { HallOfFameController } from "./presentation/hall-of-fame.controller.js"
import { SeasonStandingsController } from "./presentation/season-standings.controller.js"
import { SeasonsController } from "./presentation/seasons.controller.js"

const now = () => new Date()

const providers: Provider[] = [
  {
    provide: SEASON_READER,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSeasonReader(db),
  },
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
    provide: HALL_OF_FAME_READER,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleHallOfFame(db),
  },
  {
    provide: ListSeasons,
    inject: [SEASON_READER],
    useFactory: (seasons: SeasonReader) => new ListSeasons(seasons),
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
    ],
    useFactory: (
      snapshot: ReadSnapshot,
      seasons: SeasonReader,
      numbers: SeasonNumbersReader,
      history: SeasonHistory,
      snapshots: SeasonSnapshotStore
    ) => new GetSeasonRanking(snapshot, seasons, numbers, history, snapshots),
  },
  {
    provide: GetHallOfFame,
    inject: [
      READ_SNAPSHOT,
      SEASON_READER,
      HALL_OF_FAME_READER,
      SEASON_HISTORY,
      SEASON_SNAPSHOT_STORE,
    ],
    useFactory: (
      snapshot: ReadSnapshot,
      seasons: SeasonReader,
      hall: HallOfFameReader,
      history: SeasonHistory,
      snapshots: SeasonSnapshotStore
    ) => new GetHallOfFame(snapshot, seasons, hall, history, snapshots),
  },
  {
    provide: PreviewSeasonClosing,
    inject: [READ_SNAPSHOT, SEASON_READER, SeasonNumbersReader],
    useFactory: (
      snapshot: ReadSnapshot,
      seasons: SeasonReader,
      numbers: SeasonNumbersReader
    ) => new PreviewSeasonClosing(snapshot, seasons, numbers, now),
  },
  {
    provide: CloseSeason,
    inject: [
      SeasonTransactionRunner,
      SEASON_TURN,
      SEASON_READER,
      SeasonNumbersReader,
      SEASON_SNAPSHOT_STORE,
    ],
    useFactory: (
      transactions: TransactionRunner,
      turn: SeasonTurn,
      seasons: SeasonReader,
      numbers: SeasonNumbersReader,
      snapshots: SeasonSnapshotStore
    ) => new CloseSeason(transactions, turn, seasons, numbers, snapshots, now),
  },
]

@Module({
  controllers: [
    SeasonsController,
    SeasonStandingsController,
    HallOfFameController,
  ],
  providers,
})
export class SeasonsModule {}
