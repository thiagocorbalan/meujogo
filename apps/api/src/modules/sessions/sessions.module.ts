import { createHash, randomInt, randomUUID } from "node:crypto"
import {
  Global,
  Logger,
  Module,
  type MiddlewareConsumer,
  type NestModule,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  type Provider,
} from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import type { Env } from "../../config/env.js"
import { DATABASE, type Database } from "../../db/database.js"
import { privateResponse } from "../../http/private-response.js"
import { sameSiteResponse } from "../../http/same-site-response.js"
import { ACCOUNT_GAMES } from "../../kernel/account-games.js"
import { CHAMPION_PHOTO_URLS } from "../../kernel/champion-photo-urls.js"
import { LIVE_UPDATES, type LiveUpdates } from "../../kernel/live-updates.js"
import { OPEN_GAMES, type OpenGames } from "../../kernel/open-games.js"
import { PLAYER_GAMES } from "../../kernel/player-games.js"
import {
  PRIVATE_IMAGE_STORE,
  type PrivateImageStore,
} from "../../kernel/private-image-store.js"
import { READ_SNAPSHOT, type ReadSnapshot } from "../../kernel/read-snapshot.js"
import {
  AFTER_COMMIT,
  TRANSACTION_RUNNER,
  type AfterCommit,
  type TransactionRunner,
} from "../../kernel/transaction-runner.js"
import { VENUE_VESTS, type VenueVests } from "../../kernel/venue-vests.js"
import { AccountInGames } from "./application/account-in-games.js"
import { AddLateGoal } from "./application/add-late-goal.js"
import { AnswerMyAttendance } from "./application/answer-my-attendance.js"
import { ApplyRotation } from "./application/apply-rotation.js"
import { AttendanceRecorder } from "./application/attendance-recorder.js"
import { BetweenMatchesReader } from "./application/between-matches.js"
import { CancelSession } from "./application/cancel-session.js"
import { ChangeAttendance } from "./application/change-attendance.js"
import { ChangeChampionPhoto } from "./application/change-champion-photo.js"
import { ChangeLineup } from "./application/change-lineup.js"
import { ChangeMatchClock } from "./application/change-match-clock.js"
import { ChangeNextGoalkeeper } from "./application/change-next-goalkeeper.js"
import { ChooseQueueTeam } from "./application/choose-queue-team.js"
import { ClockWriter } from "./application/clock-writer.js"
import { CloseSession } from "./application/close-session.js"
import { CorrectEvent } from "./application/correct-event.js"
import { CorrectedResult } from "./application/corrected-result.js"
import { CreateSession } from "./application/create-session.js"
import { DeleteChampionPhoto } from "./application/delete-champion-photo.js"
import { DeleteEvent } from "./application/delete-event.js"
import { DescribeSession } from "./application/describe-session.js"
import { DrawPoolLoader } from "./application/draw-pool-loader.js"
import { DrawStateLoader } from "./application/draw-state-loader.js"
import { FinishMatch } from "./application/finish-match.js"
import { FormTeam } from "./application/form-team.js"
import { GetAttendance } from "./application/get-attendance.js"
import { GetCurrentSession } from "./application/get-current-session.js"
import { GetDayRanking } from "./application/get-day-ranking.js"
import { GetMatch } from "./application/get-match.js"
import { GetNextMatch } from "./application/get-next-match.js"
import { GetSession } from "./application/get-session.js"
import { InjuryLedger } from "./application/injury-ledger.js"
import { LineupNews } from "./application/lineup-news.js"
import { LockedMatchLoader } from "./application/locked-match-loader.js"
import {
  ACCOUNT_ATTENDANCE,
  type AccountAttendance,
} from "./application/ports/account-attendance.js"
import {
  ROSTER_READER,
  type RosterReader,
} from "./application/ports/attendance-roster.js"
import {
  ATTENDANCE_WRITER,
  type AttendanceWriter,
} from "./application/ports/attendance-writer.js"
import {
  CHAMPION_PHOTO_KEYS,
  CHAMPION_PHOTO_READER,
  CHAMPION_PHOTO_WRITER,
  type ChampionPhotoKeys,
  type ChampionPhotoReader,
  type ChampionPhotoWriter,
} from "./application/ports/champion-photo-store.js"
import {
  CURRENT_SESSION_READER,
  type CurrentSessionReader,
} from "./application/ports/current-session-reader.js"
import {
  CLOSING_READER,
  type ClosingReader,
} from "./application/ports/closing-reader.js"
import {
  DAY_RANKING_READER,
  type DayRankingReader,
} from "./application/ports/day-ranking-reader.js"
import {
  DRAW_WRITER,
  type DrawWriter,
} from "./application/ports/draw-writer.js"
import {
  GOAL_HISTORY,
  type GoalHistory,
} from "./application/ports/goal-history.js"
import {
  MATCH_EVENT_READER,
  MATCH_EVENT_WRITER,
  type MatchEventReader,
  type MatchEventWriter,
} from "./application/ports/match-event-store.js"
import {
  MATCH_READER,
  MATCH_WRITER,
  type MatchReader,
  type MatchWriter,
} from "./application/ports/match-store.js"
import {
  OPEN_GAMES_READER,
  type OpenGamesReader,
} from "./application/ports/open-games-reader.js"
import {
  PLAYER_ATTRIBUTES_READER,
  type PlayerAttributesReader,
} from "./application/ports/player-attributes-reader.js"
import {
  PLAYER_REGISTRY,
  type PlayerRegistry,
} from "./application/ports/player-registry.js"
import {
  ROTATION_READER,
  ROTATION_WRITER,
  type RotationReader,
  type RotationWriter,
} from "./application/ports/rotation-store.js"
import {
  SESSION_CANCELER,
  type SessionCanceler,
} from "./application/ports/session-canceler.js"
import {
  SESSION_FINDER,
  type SessionFinder,
} from "./application/ports/session-finder.js"
import {
  OPEN_SESSIONS_LOCK,
  SESSION_LOCK,
  type OpenSessionsLock,
  type SessionLock,
} from "./application/ports/session-lock.js"
import {
  SESSION_RESULT_READER,
  SESSION_RESULT_WRITER,
  type SessionResultReader,
  type SessionResultWriter,
} from "./application/ports/session-result-store.js"
import {
  SESSION_SCHEDULER,
  type SessionScheduler,
} from "./application/ports/session-scheduler.js"
import {
  SETUP_READER,
  SETUP_WRITER,
  type SetupReader,
  type SetupWriter,
} from "./application/ports/setup-store.js"
import {
  VEST_SET_READER,
  type VestSetReader,
} from "./application/ports/vest-set-reader.js"
import { MatchCloser } from "./application/match-closer.js"
import { MatchCorrector } from "./application/match-corrector.js"
import { MatchGoalkeepers } from "./application/match-goalkeepers.js"
import { PlayerInGames } from "./application/player-in-games.js"
import { PreviewClosing } from "./application/preview-closing.js"
import { PreviewDraw } from "./application/preview-draw.js"
import { PreviewLineup } from "./application/preview-lineup.js"
import { PromoteFromQueue } from "./application/promote-from-queue.js"
import { ReadChampionPhoto } from "./application/read-champion-photo.js"
import { RecordEvent } from "./application/record-event.js"
import { ReopenAttendance } from "./application/reopen-attendance.js"
import { ReplaceChampionPhoto } from "./application/replace-champion-photo.js"
import { SaveDraw } from "./application/save-draw.js"
import { SaveSetup } from "./application/save-setup.js"
import { SetAssist } from "./application/set-assist.js"
import { SetPlayerAttendance } from "./application/set-player-attendance.js"
import { SettleTiebreak } from "./application/settle-tiebreak.js"
import { SquadLedger } from "./application/squad-ledger.js"
import { SquadLock } from "./application/squad-lock.js"
import { StartMatch } from "./application/start-match.js"
import { SubstituteBetweenMatches } from "./application/substitute-between-matches.js"
import { TeamMoves } from "./application/team-moves.js"
import { TellOpenGames } from "./application/tell-open-games.js"
import { UndoEvent } from "./application/undo-event.js"
import { SweepChampionPhotos } from "./application/sweep-champion-photos.js"
import { DrizzleAccountAttendance } from "./infrastructure/drizzle-account-attendance.js"
import { DrizzleAttendance } from "./infrastructure/drizzle-attendance.js"
import { DrizzleChampionPhotos } from "./infrastructure/drizzle-champion-photos.js"
import { DrizzleDayRanking } from "./infrastructure/drizzle-day-ranking.js"
import { DrizzleDrawSources } from "./infrastructure/drizzle-draw-sources.js"
import { DrizzleDrawWriter } from "./infrastructure/drizzle-draw-writer.js"
import { DrizzleGoalHistory } from "./infrastructure/drizzle-goal-history.js"
import { DrizzleMatchEvents } from "./infrastructure/drizzle-match-events.js"
import { DrizzleMatches } from "./infrastructure/drizzle-matches.js"
import { DrizzlePlayerRegistry } from "./infrastructure/drizzle-player-registry.js"
import { DrizzleRotation } from "./infrastructure/drizzle-rotation.js"
import { DrizzleSessionReader } from "./infrastructure/drizzle-session-reader.js"
import { DrizzleSessionResults } from "./infrastructure/drizzle-session-results.js"
import { DrizzleSessionScheduler } from "./infrastructure/drizzle-session-scheduler.js"
import { DrizzleSessionWriter } from "./infrastructure/drizzle-session-writer.js"
import { DrizzleSetup } from "./infrastructure/drizzle-setup.js"
import { PhotoSweepTimer } from "./infrastructure/photo-sweep-timer.js"
import { SessionTransactionRunner } from "./infrastructure/session-transaction-runner.js"
import { AttendanceController } from "./presentation/attendance.controller.js"
import { ChampionPhotoAddresses } from "./infrastructure/champion-photo-addresses.js"
import { ChampionPhotoController } from "./presentation/champion-photo.controller.js"
import { ClosingController } from "./presentation/closing.controller.js"
import { DayRankingController } from "./presentation/day-ranking.controller.js"
import { DrawController } from "./presentation/draw.controller.js"
import { MatchCorrectionsController } from "./presentation/match-corrections.controller.js"
import { MatchPresenter } from "./presentation/match-presenter.js"
import { MatchesController } from "./presentation/matches.controller.js"
import { NextMatchPresenter } from "./presentation/next-match-presenter.js"
import { RotationController } from "./presentation/rotation.controller.js"
import { SessionPresenter } from "./presentation/session-presenter.js"
import { SessionsController } from "./presentation/sessions.controller.js"
import { SetupController } from "./presentation/setup.controller.js"
import { SubstitutionsController } from "./presentation/substitutions.controller.js"

// The limit of `randomInt`.
const SEEDS = 2 ** 48 - 1

const now = () => new Date()
const newId = () => randomUUID()
const newSeed = () => randomInt(SEEDS)
const digest = (text: string) =>
  createHash("sha256").update(text).digest("base64url")

const logger = new Logger("OpenGames")

// Driver errors put query params in the message, so only the name is logged.
const reportFailure = (error: unknown) =>
  logger.warn(
    `Open games were not told (${error instanceof Error ? error.name : typeof error})`
  )

const adapters: Provider[] = [
  {
    provide: SessionTransactionRunner,
    inject: [TRANSACTION_RUNNER, DATABASE],
    useFactory: (transactions: TransactionRunner, db: Database) =>
      new SessionTransactionRunner(transactions, db),
  },
  {
    provide: DrizzleSessionReader,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSessionReader(db),
  },
  { provide: SESSION_FINDER, useExisting: DrizzleSessionReader },
  { provide: CURRENT_SESSION_READER, useExisting: DrizzleSessionReader },
  { provide: OPEN_GAMES_READER, useExisting: DrizzleSessionReader },
  {
    provide: DrizzleSessionWriter,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSessionWriter(db),
  },
  { provide: SESSION_LOCK, useExisting: DrizzleSessionWriter },
  { provide: OPEN_SESSIONS_LOCK, useExisting: DrizzleSessionWriter },
  { provide: SESSION_CANCELER, useExisting: DrizzleSessionWriter },
  {
    provide: SESSION_SCHEDULER,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSessionScheduler(db),
  },
  {
    provide: DrizzleAttendance,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleAttendance(db),
  },
  { provide: ROSTER_READER, useExisting: DrizzleAttendance },
  { provide: ATTENDANCE_WRITER, useExisting: DrizzleAttendance },
  {
    provide: PLAYER_REGISTRY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzlePlayerRegistry(db),
  },
  {
    provide: ACCOUNT_ATTENDANCE,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleAccountAttendance(db),
  },
  {
    provide: DrizzleDrawSources,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleDrawSources(db),
  },
  { provide: PLAYER_ATTRIBUTES_READER, useExisting: DrizzleDrawSources },
  { provide: VEST_SET_READER, useExisting: DrizzleDrawSources },
  {
    provide: DRAW_WRITER,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleDrawWriter(db),
  },
  {
    provide: DrizzleSetup,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSetup(db),
  },
  { provide: SETUP_READER, useExisting: DrizzleSetup },
  { provide: SETUP_WRITER, useExisting: DrizzleSetup },
  {
    provide: DrizzleMatches,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleMatches(db),
  },
  { provide: MATCH_READER, useExisting: DrizzleMatches },
  { provide: MATCH_WRITER, useExisting: DrizzleMatches },
  {
    provide: DrizzleMatchEvents,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleMatchEvents(db),
  },
  { provide: MATCH_EVENT_READER, useExisting: DrizzleMatchEvents },
  { provide: MATCH_EVENT_WRITER, useExisting: DrizzleMatchEvents },
  {
    provide: DrizzleRotation,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleRotation(db),
  },
  { provide: ROTATION_READER, useExisting: DrizzleRotation },
  { provide: ROTATION_WRITER, useExisting: DrizzleRotation },
  {
    provide: GOAL_HISTORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleGoalHistory(db),
  },
  {
    provide: DrizzleSessionResults,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSessionResults(db),
  },
  { provide: SESSION_RESULT_READER, useExisting: DrizzleSessionResults },
  { provide: SESSION_RESULT_WRITER, useExisting: DrizzleSessionResults },
  { provide: CLOSING_READER, useExisting: DrizzleSessionResults },
  {
    provide: DAY_RANKING_READER,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleDayRanking(db),
  },
  ...[CHAMPION_PHOTO_READER, CHAMPION_PHOTO_WRITER, CHAMPION_PHOTO_KEYS].map(
    (provide) => ({
      provide,
      inject: [DATABASE],
      useFactory: (db: Database) => new DrizzleChampionPhotos(db),
    })
  ),
]

const useCases: Provider[] = [
  {
    provide: GetCurrentSession,
    inject: [READ_SNAPSHOT, CURRENT_SESSION_READER, DescribeSession],
    useFactory: (
      snapshot: ReadSnapshot,
      sessions: CurrentSessionReader,
      describeSession: DescribeSession
    ) => new GetCurrentSession(snapshot, sessions, describeSession, now),
  },
  {
    provide: CreateSession,
    inject: [SessionTransactionRunner, SESSION_SCHEDULER, LIVE_UPDATES],
    useFactory: (
      transactions: TransactionRunner,
      scheduler: SessionScheduler,
      updates: LiveUpdates
    ) => new CreateSession(transactions, scheduler, updates),
  },
  {
    provide: GetSession,
    inject: [READ_SNAPSHOT, SESSION_FINDER, DescribeSession],
    useFactory: (
      snapshot: ReadSnapshot,
      sessions: SessionFinder,
      describeSession: DescribeSession
    ) => new GetSession(snapshot, sessions, describeSession, now),
  },
  {
    provide: DescribeSession,
    inject: [
      ROSTER_READER,
      SETUP_READER,
      VEST_SET_READER,
      MATCH_READER,
      MATCH_EVENT_READER,
      SESSION_RESULT_READER,
    ],
    useFactory: (
      rosters: RosterReader,
      setups: SetupReader,
      vests: VestSetReader,
      matches: MatchReader,
      events: MatchEventReader,
      results: SessionResultReader
    ) =>
      new DescribeSession(
        rosters,
        setups,
        vests,
        matches,
        events,
        results,
        now
      ),
  },
  {
    provide: CancelSession,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      SESSION_CANCELER,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      canceler: SessionCanceler,
      updates: LiveUpdates
    ) => new CancelSession(transactions, sessions, canceler, now, updates),
  },
]

const closingUseCases: Provider[] = [
  {
    provide: PreviewClosing,
    inject: [
      READ_SNAPSHOT,
      SESSION_FINDER,
      MATCH_READER,
      CLOSING_READER,
      ROSTER_READER,
      MATCH_EVENT_READER,
      SESSION_RESULT_READER,
    ],
    useFactory: (
      snapshot: ReadSnapshot,
      sessions: SessionFinder,
      matches: MatchReader,
      closing: ClosingReader,
      rosters: RosterReader,
      events: MatchEventReader,
      results: SessionResultReader
    ) =>
      new PreviewClosing(
        snapshot,
        sessions,
        matches,
        closing,
        rosters,
        events,
        results
      ),
  },
  {
    provide: CloseSession,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      MATCH_READER,
      CLOSING_READER,
      PLAYER_REGISTRY,
      ROSTER_READER,
      MATCH_EVENT_READER,
      SESSION_RESULT_WRITER,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      matches: MatchReader,
      closing: ClosingReader,
      registry: PlayerRegistry,
      rosters: RosterReader,
      events: MatchEventReader,
      results: SessionResultWriter,
      updates: LiveUpdates
    ) =>
      new CloseSession(
        transactions,
        sessions,
        matches,
        closing,
        registry,
        rosters,
        events,
        results,
        now,
        updates
      ),
  },
  {
    provide: GetDayRanking,
    inject: [
      READ_SNAPSHOT,
      SESSION_FINDER,
      SESSION_RESULT_READER,
      MATCH_READER,
      DAY_RANKING_READER,
      ROSTER_READER,
      CHAMPION_PHOTO_READER,
    ],
    useFactory: (
      snapshot: ReadSnapshot,
      sessions: SessionFinder,
      results: SessionResultReader,
      matches: MatchReader,
      ranking: DayRankingReader,
      rosters: RosterReader,
      photos: ChampionPhotoReader
    ) =>
      new GetDayRanking(
        snapshot,
        sessions,
        results,
        matches,
        ranking,
        rosters,
        photos
      ),
  },
]

const championPhotoUseCases: Provider[] = [
  {
    provide: PhotoSweepTimer,
    inject: [PRIVATE_IMAGE_STORE, CHAMPION_PHOTO_KEYS],
    useFactory: (images: PrivateImageStore, photos: ChampionPhotoKeys) =>
      new PhotoSweepTimer(
        new SweepChampionPhotos(images, photos, now),
        new Logger("ChampionPhotos")
      ),
  },
  {
    provide: ReadChampionPhoto,
    inject: [CHAMPION_PHOTO_READER, PRIVATE_IMAGE_STORE],
    useFactory: (photos: ChampionPhotoReader, images: PrivateImageStore) =>
      new ReadChampionPhoto(photos, images),
  },
  {
    provide: ReplaceChampionPhoto,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      CHAMPION_PHOTO_READER,
      CHAMPION_PHOTO_WRITER,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      reader: ChampionPhotoReader,
      writer: ChampionPhotoWriter
    ) => new ReplaceChampionPhoto(transactions, sessions, reader, writer),
  },
  {
    provide: ChangeChampionPhoto,
    inject: [
      SESSION_FINDER,
      PRIVATE_IMAGE_STORE,
      ReplaceChampionPhoto,
      LIVE_UPDATES,
    ],
    useFactory: (
      sessions: SessionFinder,
      images: PrivateImageStore,
      replacePhoto: ReplaceChampionPhoto,
      updates: LiveUpdates
    ) => new ChangeChampionPhoto(sessions, images, replacePhoto, updates),
  },
  {
    provide: DeleteChampionPhoto,
    inject: [PRIVATE_IMAGE_STORE, ReplaceChampionPhoto, LIVE_UPDATES],
    useFactory: (
      images: PrivateImageStore,
      replacePhoto: ReplaceChampionPhoto,
      updates: LiveUpdates
    ) => new DeleteChampionPhoto(images, replacePhoto, updates),
  },
]

const attendanceUseCases: Provider[] = [
  {
    provide: AttendanceRecorder,
    inject: [ROSTER_READER, ATTENDANCE_WRITER],
    useFactory: (rosters: RosterReader, writer: AttendanceWriter) =>
      new AttendanceRecorder(rosters, writer),
  },
  {
    provide: ChangeAttendance,
    inject: [
      SessionTransactionRunner,
      OPEN_SESSIONS_LOCK,
      PLAYER_REGISTRY,
      AttendanceRecorder,
      MATCH_READER,
      LIVE_UPDATES,
      OPEN_GAMES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: OpenSessionsLock,
      registry: PlayerRegistry,
      recorder: AttendanceRecorder,
      matches: MatchReader,
      updates: LiveUpdates,
      openGames: OpenGames
    ) =>
      new ChangeAttendance(
        transactions,
        sessions,
        registry,
        recorder,
        matches,
        now,
        updates,
        openGames
      ),
  },
  {
    provide: GetAttendance,
    inject: [SESSION_FINDER, ROSTER_READER, MATCH_READER],
    useFactory: (
      sessions: SessionFinder,
      rosters: RosterReader,
      matches: MatchReader
    ) => new GetAttendance(sessions, rosters, matches, now),
  },
  {
    provide: AnswerMyAttendance,
    inject: [ChangeAttendance, PLAYER_REGISTRY],
    useFactory: (attendance: ChangeAttendance, registry: PlayerRegistry) =>
      new AnswerMyAttendance(attendance, registry),
  },
  {
    provide: SetPlayerAttendance,
    inject: [ChangeAttendance, PLAYER_REGISTRY],
    useFactory: (attendance: ChangeAttendance, registry: PlayerRegistry) =>
      new SetPlayerAttendance(attendance, registry),
  },
  {
    provide: PromoteFromQueue,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      ROSTER_READER,
      TeamMoves,
      MATCH_READER,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      rosters: RosterReader,
      teamMoves: TeamMoves,
      matches: MatchReader,
      updates: LiveUpdates
    ) =>
      new PromoteFromQueue(
        transactions,
        sessions,
        rosters,
        teamMoves,
        matches,
        now,
        updates
      ),
  },
]

const drawUseCases: Provider[] = [
  {
    provide: DrawPoolLoader,
    inject: [ROSTER_READER],
    useFactory: (rosters: RosterReader) => new DrawPoolLoader(rosters, digest),
  },
  {
    provide: DrawStateLoader,
    inject: [
      SESSION_FINDER,
      DrawPoolLoader,
      PLAYER_ATTRIBUTES_READER,
      GOAL_HISTORY,
    ],
    useFactory: (
      sessions: SessionFinder,
      pools: DrawPoolLoader,
      attributes: PlayerAttributesReader,
      goals: GoalHistory
    ) => new DrawStateLoader(sessions, pools, attributes, goals),
  },
  {
    provide: PreviewDraw,
    inject: [DrawStateLoader, VEST_SET_READER],
    useFactory: (states: DrawStateLoader, vests: VestSetReader) =>
      new PreviewDraw(states, vests, newSeed),
  },
  {
    provide: PreviewLineup,
    inject: [DrawStateLoader, VEST_SET_READER],
    useFactory: (states: DrawStateLoader, vests: VestSetReader) =>
      new PreviewLineup(states, vests),
  },
  {
    provide: SaveDraw,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      DrawPoolLoader,
      VEST_SET_READER,
      DRAW_WRITER,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      pools: DrawPoolLoader,
      vests: VestSetReader,
      writer: DrawWriter,
      updates: LiveUpdates
    ) =>
      new SaveDraw(transactions, sessions, pools, vests, writer, now, updates),
  },
  {
    provide: ReopenAttendance,
    inject: [SessionTransactionRunner, SESSION_LOCK, DRAW_WRITER, LIVE_UPDATES],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      writer: DrawWriter,
      updates: LiveUpdates
    ) => new ReopenAttendance(transactions, sessions, writer, updates),
  },
]

const setupUseCases: Provider[] = [
  {
    provide: SaveSetup,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      ROSTER_READER,
      SETUP_WRITER,
      VENUE_VESTS,
      SETUP_READER,
      LIVE_UPDATES,
      OPEN_GAMES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      rosters: RosterReader,
      writer: SetupWriter,
      venues: VenueVests,
      setups: SetupReader,
      updates: LiveUpdates,
      openGames: OpenGames
    ) =>
      new SaveSetup(
        transactions,
        sessions,
        rosters,
        writer,
        venues,
        setups,
        updates,
        openGames
      ),
  },
]

const matchUseCases: Provider[] = [
  {
    provide: MatchGoalkeepers,
    inject: [SETUP_READER, SETUP_WRITER],
    useFactory: (reader: SetupReader, writer: SetupWriter) =>
      new MatchGoalkeepers(reader, writer),
  },
  {
    provide: ClockWriter,
    inject: [MATCH_WRITER, MATCH_EVENT_WRITER],
    useFactory: (matches: MatchWriter, events: MatchEventWriter) =>
      new ClockWriter(matches, events),
  },
  {
    provide: MatchCloser,
    inject: [
      MATCH_READER,
      MATCH_WRITER,
      MatchGoalkeepers,
      MATCH_EVENT_READER,
      ClockWriter,
    ],
    useFactory: (
      reader: MatchReader,
      writer: MatchWriter,
      goalkeepers: MatchGoalkeepers,
      events: MatchEventReader,
      clocks: ClockWriter
    ) => new MatchCloser(reader, writer, goalkeepers, events, clocks),
  },
  {
    provide: StartMatch,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      BetweenMatchesReader,
      MatchGoalkeepers,
      MATCH_WRITER,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      between: BetweenMatchesReader,
      goalkeepers: MatchGoalkeepers,
      writer: MatchWriter,
      updates: LiveUpdates
    ) =>
      new StartMatch(
        transactions,
        sessions,
        between,
        goalkeepers,
        writer,
        now,
        updates
      ),
  },
  {
    provide: GetMatch,
    inject: [
      READ_SNAPSHOT,
      SESSION_FINDER,
      ROSTER_READER,
      SETUP_READER,
      MATCH_READER,
      MATCH_EVENT_READER,
    ],
    useFactory: (
      snapshot: ReadSnapshot,
      sessions: SessionFinder,
      rosters: RosterReader,
      setups: SetupReader,
      matches: MatchReader,
      events: MatchEventReader
    ) =>
      new GetMatch(snapshot, sessions, rosters, setups, matches, events, now),
  },
  {
    provide: ChangeMatchClock,
    inject: [
      SessionTransactionRunner,
      LockedMatchLoader,
      ClockWriter,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      matches: LockedMatchLoader,
      writer: ClockWriter,
      updates: LiveUpdates
    ) => new ChangeMatchClock(transactions, matches, writer, updates),
  },
  {
    provide: FinishMatch,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      ROSTER_READER,
      MATCH_READER,
      MATCH_EVENT_READER,
      MATCH_WRITER,
      MatchCloser,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      rosters: RosterReader,
      matches: MatchReader,
      events: MatchEventReader,
      writer: MatchWriter,
      closer: MatchCloser,
      updates: LiveUpdates
    ) =>
      new FinishMatch(
        transactions,
        sessions,
        rosters,
        matches,
        events,
        writer,
        closer,
        now,
        updates
      ),
  },
  {
    provide: LockedMatchLoader,
    inject: [SquadLock, MATCH_READER, MATCH_EVENT_READER],
    useFactory: (
      squads: SquadLock,
      matches: MatchReader,
      events: MatchEventReader
    ) => new LockedMatchLoader(squads, matches, events, now),
  },
  {
    provide: SquadLock,
    inject: [SESSION_LOCK, OPEN_SESSIONS_LOCK],
    useFactory: (sessions: SessionLock, openSessions: OpenSessionsLock) =>
      new SquadLock(sessions, openSessions),
  },
  {
    provide: RecordEvent,
    inject: [
      SessionTransactionRunner,
      LockedMatchLoader,
      MATCH_EVENT_WRITER,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      matches: LockedMatchLoader,
      writer: MatchEventWriter,
      updates: LiveUpdates
    ) => new RecordEvent(transactions, matches, writer, updates),
  },
  {
    provide: SetAssist,
    inject: [
      SessionTransactionRunner,
      LockedMatchLoader,
      MATCH_EVENT_WRITER,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      matches: LockedMatchLoader,
      writer: MatchEventWriter,
      updates: LiveUpdates
    ) => new SetAssist(transactions, matches, writer, updates),
  },
]

const lineupUseCases: Provider[] = [
  {
    provide: InjuryLedger,
    inject: [AttendanceRecorder, ATTENDANCE_WRITER, TeamMoves, PLAYER_REGISTRY],
    useFactory: (
      recorder: AttendanceRecorder,
      writer: AttendanceWriter,
      teamMoves: TeamMoves,
      registry: PlayerRegistry
    ) => new InjuryLedger(recorder, writer, teamMoves, registry),
  },
  {
    provide: SquadLedger,
    inject: [
      ROSTER_READER,
      ATTENDANCE_WRITER,
      TeamMoves,
      PLAYER_REGISTRY,
      InjuryLedger,
    ],
    useFactory: (
      rosters: RosterReader,
      writer: AttendanceWriter,
      teamMoves: TeamMoves,
      registry: PlayerRegistry,
      injuries: InjuryLedger
    ) => new SquadLedger(rosters, writer, teamMoves, registry, injuries),
  },
  {
    provide: LineupNews,
    inject: [LIVE_UPDATES, OPEN_GAMES],
    useFactory: (updates: LiveUpdates, openGames: OpenGames) =>
      new LineupNews(updates, openGames),
  },
  {
    provide: ChangeLineup,
    inject: [
      SessionTransactionRunner,
      LockedMatchLoader,
      ROSTER_READER,
      SETUP_READER,
      MATCH_WRITER,
      MATCH_EVENT_WRITER,
      SquadLedger,
      LineupNews,
    ],
    useFactory: (
      transactions: TransactionRunner,
      matches: LockedMatchLoader,
      rosters: RosterReader,
      setups: SetupReader,
      writer: MatchWriter,
      events: MatchEventWriter,
      ledger: SquadLedger,
      news: LineupNews
    ) =>
      new ChangeLineup(
        transactions,
        matches,
        rosters,
        setups,
        writer,
        events,
        ledger,
        news
      ),
  },
  {
    provide: SubstituteBetweenMatches,
    inject: [
      SessionTransactionRunner,
      SquadLock,
      ROSTER_READER,
      MATCH_READER,
      SquadLedger,
      MatchGoalkeepers,
      LineupNews,
    ],
    useFactory: (
      transactions: TransactionRunner,
      squads: SquadLock,
      rosters: RosterReader,
      matches: MatchReader,
      ledger: SquadLedger,
      goalkeepers: MatchGoalkeepers,
      news: LineupNews
    ) =>
      new SubstituteBetweenMatches(
        transactions,
        squads,
        rosters,
        matches,
        ledger,
        goalkeepers,
        now,
        news
      ),
  },
  {
    provide: ChangeNextGoalkeeper,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      ROSTER_READER,
      SETUP_READER,
      SETUP_WRITER,
      MATCH_READER,
      MATCH_EVENT_READER,
      MATCH_EVENT_WRITER,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      rosters: RosterReader,
      setups: SetupReader,
      writer: SetupWriter,
      matches: MatchReader,
      events: MatchEventReader,
      recorder: MatchEventWriter,
      updates: LiveUpdates
    ) =>
      new ChangeNextGoalkeeper(
        transactions,
        sessions,
        rosters,
        setups,
        writer,
        matches,
        events,
        recorder,
        now,
        updates
      ),
  },
]

const correctionUseCases: Provider[] = [
  {
    provide: UndoEvent,
    inject: [
      SessionTransactionRunner,
      LockedMatchLoader,
      MATCH_EVENT_READER,
      MATCH_EVENT_WRITER,
      MATCH_WRITER,
      SquadLedger,
      LineupNews,
    ],
    useFactory: (
      transactions: TransactionRunner,
      matches: LockedMatchLoader,
      reader: MatchEventReader,
      events: MatchEventWriter,
      writer: MatchWriter,
      ledger: SquadLedger,
      news: LineupNews
    ) =>
      new UndoEvent(
        transactions,
        matches,
        reader,
        events,
        writer,
        ledger,
        news
      ),
  },
  {
    provide: CorrectedResult,
    inject: [
      ROSTER_READER,
      MATCH_READER,
      MATCH_WRITER,
      ROTATION_WRITER,
      MatchCloser,
    ],
    useFactory: (
      rosters: RosterReader,
      matches: MatchReader,
      writer: MatchWriter,
      rotations: RotationWriter,
      closer: MatchCloser
    ) => new CorrectedResult(rosters, matches, writer, rotations, closer),
  },
  {
    provide: MatchCorrector,
    inject: [
      SessionTransactionRunner,
      LockedMatchLoader,
      MATCH_EVENT_WRITER,
      CorrectedResult,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      matches: LockedMatchLoader,
      writer: MatchEventWriter,
      result: CorrectedResult,
      updates: LiveUpdates
    ) => new MatchCorrector(transactions, matches, writer, result, updates),
  },
  ...[CorrectEvent, DeleteEvent, AddLateGoal].map((UseCase) => ({
    provide: UseCase,
    inject: [MatchCorrector],
    useFactory: (corrector: MatchCorrector) => new UseCase(corrector),
  })),
]

const rotationUseCases: Provider[] = [
  {
    provide: BetweenMatchesReader,
    inject: [ROSTER_READER, MATCH_READER, MATCH_EVENT_READER, ROTATION_READER],
    useFactory: (
      rosters: RosterReader,
      matches: MatchReader,
      events: MatchEventReader,
      rotations: RotationReader
    ) => new BetweenMatchesReader(rosters, matches, events, rotations),
  },
  {
    provide: TeamMoves,
    inject: [ATTENDANCE_WRITER],
    useFactory: (writer: AttendanceWriter) => new TeamMoves(writer),
  },
  {
    provide: GetNextMatch,
    inject: [
      READ_SNAPSHOT,
      SESSION_FINDER,
      BetweenMatchesReader,
      SETUP_READER,
      VEST_SET_READER,
    ],
    useFactory: (
      snapshot: ReadSnapshot,
      sessions: SessionFinder,
      between: BetweenMatchesReader,
      setups: SetupReader,
      vests: VestSetReader
    ) => new GetNextMatch(snapshot, sessions, between, setups, vests, now),
  },
  {
    provide: SettleTiebreak,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      ROSTER_READER,
      MATCH_READER,
      MATCH_WRITER,
      MatchCloser,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      rosters: RosterReader,
      matches: MatchReader,
      writer: MatchWriter,
      closer: MatchCloser,
      updates: LiveUpdates
    ) =>
      new SettleTiebreak(
        transactions,
        sessions,
        rosters,
        matches,
        writer,
        closer,
        now,
        newId,
        updates
      ),
  },
  {
    provide: ChooseQueueTeam,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      BetweenMatchesReader,
      ROTATION_WRITER,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      between: BetweenMatchesReader,
      writer: RotationWriter,
      updates: LiveUpdates
    ) => new ChooseQueueTeam(transactions, sessions, between, writer, updates),
  },
  {
    provide: ApplyRotation,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      BetweenMatchesReader,
      ROTATION_READER,
      ROTATION_WRITER,
      TeamMoves,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      between: BetweenMatchesReader,
      reader: RotationReader,
      writer: RotationWriter,
      teamMoves: TeamMoves,
      updates: LiveUpdates
    ) =>
      new ApplyRotation(
        transactions,
        sessions,
        between,
        reader,
        writer,
        teamMoves,
        now,
        updates
      ),
  },
  {
    provide: FormTeam,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      BetweenMatchesReader,
      ROTATION_WRITER,
      TeamMoves,
      LIVE_UPDATES,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      between: BetweenMatchesReader,
      writer: RotationWriter,
      teamMoves: TeamMoves,
      updates: LiveUpdates
    ) =>
      new FormTeam(
        transactions,
        sessions,
        between,
        writer,
        teamMoves,
        now,
        updates
      ),
  },
]

const offeredToOtherModules: Provider[] = [
  {
    provide: PLAYER_GAMES,
    inject: [
      SessionTransactionRunner,
      OPEN_SESSIONS_LOCK,
      PLAYER_REGISTRY,
      AttendanceRecorder,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: OpenSessionsLock,
      registry: PlayerRegistry,
      recorder: AttendanceRecorder
    ) => new PlayerInGames(transactions, sessions, registry, recorder, now),
  },
  {
    provide: OPEN_GAMES,
    inject: [AFTER_COMMIT, OPEN_GAMES_READER, LIVE_UPDATES],
    useFactory: (
      transactions: AfterCommit,
      games: OpenGamesReader,
      updates: LiveUpdates
    ) => new TellOpenGames(transactions, games, updates, reportFailure),
  },
  {
    provide: ACCOUNT_GAMES,
    inject: [ACCOUNT_ATTENDANCE, LIVE_UPDATES],
    useFactory: (attendance: AccountAttendance, updates: LiveUpdates) =>
      new AccountInGames(attendance, now, updates),
  },
  {
    provide: CHAMPION_PHOTO_URLS,
    inject: [ConfigService],
    useFactory: (config: ConfigService<Env, true>) =>
      new ChampionPhotoAddresses(
        config.get("BETTER_AUTH_URL", { infer: true }),
        digest
      ),
  },
]

@Global()
@Module({
  controllers: [
    SessionsController,
    AttendanceController,
    DrawController,
    SetupController,
    MatchesController,
    MatchCorrectionsController,
    RotationController,
    SubstitutionsController,
    ClosingController,
    DayRankingController,
    ChampionPhotoController,
  ],
  providers: [
    SessionPresenter,
    MatchPresenter,
    NextMatchPresenter,
    ...adapters,
    ...useCases,
    ...championPhotoUseCases,
    ...attendanceUseCases,
    ...drawUseCases,
    ...setupUseCases,
    ...matchUseCases,
    ...lineupUseCases,
    ...correctionUseCases,
    ...rotationUseCases,
    ...closingUseCases,
    ...offeredToOtherModules,
  ],
  exports: [PLAYER_GAMES, ACCOUNT_GAMES, OPEN_GAMES, CHAMPION_PHOTO_URLS],
})
export class SessionsModule
  implements NestModule, OnApplicationBootstrap, OnModuleDestroy
{
  constructor(private readonly photoSweep: PhotoSweepTimer) {}

  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(privateResponse, sameSiteResponse)
      .forRoutes(ChampionPhotoController)
  }

  onApplicationBootstrap(): void {
    this.photoSweep.start()
  }

  onModuleDestroy(): void {
    this.photoSweep.stop()
  }
}
