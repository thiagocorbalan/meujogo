import { createHash, randomInt } from "node:crypto"
import { Global, Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { ACCOUNT_GAMES } from "../../kernel/account-games.js"
import { PLAYER_GAMES } from "../../kernel/player-games.js"
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from "../../kernel/transaction-runner.js"
import { VENUE_VESTS, type VenueVests } from "../../kernel/venue-vests.js"
import { AccountInGames } from "./application/account-in-games.js"
import { AnswerMyAttendance } from "./application/answer-my-attendance.js"
import { AttendanceRecorder } from "./application/attendance-recorder.js"
import { CancelSession } from "./application/cancel-session.js"
import { ChangeAttendance } from "./application/change-attendance.js"
import { ChangeMatchClock } from "./application/change-match-clock.js"
import { CreateSession } from "./application/create-session.js"
import { DescribeSession } from "./application/describe-session.js"
import { DrawPoolLoader } from "./application/draw-pool-loader.js"
import { DrawStateLoader } from "./application/draw-state-loader.js"
import { FinishMatch } from "./application/finish-match.js"
import { FollowPlayerStatus } from "./application/follow-player-status.js"
import { GetAttendance } from "./application/get-attendance.js"
import { GetCurrentSession } from "./application/get-current-session.js"
import { GetMatch } from "./application/get-match.js"
import { GetSession } from "./application/get-session.js"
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
  CURRENT_SESSION_READER,
  type CurrentSessionReader,
} from "./application/ports/current-session-reader.js"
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
  PLAYER_ATTRIBUTES_READER,
  type PlayerAttributesReader,
} from "./application/ports/player-attributes-reader.js"
import {
  PLAYER_REGISTRY,
  type PlayerRegistry,
} from "./application/ports/player-registry.js"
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
import { MatchGoalkeepers } from "./application/match-goalkeepers.js"
import { PauseMatch } from "./application/pause-match.js"
import { PreviewDraw } from "./application/preview-draw.js"
import { PreviewLineup } from "./application/preview-lineup.js"
import { PromoteFromQueue } from "./application/promote-from-queue.js"
import { RecordEvent } from "./application/record-event.js"
import { ReopenAttendance } from "./application/reopen-attendance.js"
import { ResumeMatch } from "./application/resume-match.js"
import { SaveDraw } from "./application/save-draw.js"
import { SaveSetup } from "./application/save-setup.js"
import { SetAssist } from "./application/set-assist.js"
import { SetPlayerAttendance } from "./application/set-player-attendance.js"
import { StartMatch } from "./application/start-match.js"
import { DrizzleAccountAttendance } from "./infrastructure/drizzle-account-attendance.js"
import { DrizzleAttendance } from "./infrastructure/drizzle-attendance.js"
import { DrizzleDrawSources } from "./infrastructure/drizzle-draw-sources.js"
import { DrizzleDrawWriter } from "./infrastructure/drizzle-draw-writer.js"
import { DrizzleGoalHistory } from "./infrastructure/drizzle-goal-history.js"
import { DrizzleMatchEvents } from "./infrastructure/drizzle-match-events.js"
import { DrizzleMatches } from "./infrastructure/drizzle-matches.js"
import { DrizzlePlayerRegistry } from "./infrastructure/drizzle-player-registry.js"
import { DrizzleSessionReader } from "./infrastructure/drizzle-session-reader.js"
import { DrizzleSessionScheduler } from "./infrastructure/drizzle-session-scheduler.js"
import { DrizzleSessionWriter } from "./infrastructure/drizzle-session-writer.js"
import { DrizzleSetup } from "./infrastructure/drizzle-setup.js"
import { SessionTransactionRunner } from "./infrastructure/session-transaction-runner.js"
import { AttendanceController } from "./presentation/attendance.controller.js"
import { DrawController } from "./presentation/draw.controller.js"
import { MatchesController } from "./presentation/matches.controller.js"
import { SessionPresenter } from "./presentation/session-presenter.js"
import { SessionsController } from "./presentation/sessions.controller.js"
import { SetupController } from "./presentation/setup.controller.js"

// The limit of `randomInt`.
const SEEDS = 2 ** 48 - 1

const now = () => new Date()
const newSeed = () => randomInt(SEEDS)
const digest = (text: string) =>
  createHash("sha256").update(text).digest("base64url")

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
    provide: GOAL_HISTORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleGoalHistory(db),
  },
]

const useCases: Provider[] = [
  {
    provide: GetCurrentSession,
    inject: [CURRENT_SESSION_READER],
    useFactory: (sessions: CurrentSessionReader) =>
      new GetCurrentSession(sessions, now),
  },
  {
    provide: CreateSession,
    inject: [SessionTransactionRunner, SESSION_SCHEDULER],
    useFactory: (
      transactions: TransactionRunner,
      scheduler: SessionScheduler
    ) => new CreateSession(transactions, scheduler),
  },
  {
    provide: GetSession,
    inject: [SESSION_FINDER],
    useFactory: (sessions: SessionFinder) => new GetSession(sessions),
  },
  {
    provide: DescribeSession,
    inject: [
      ROSTER_READER,
      SETUP_READER,
      VEST_SET_READER,
      MATCH_READER,
      MATCH_EVENT_READER,
    ],
    useFactory: (
      rosters: RosterReader,
      setups: SetupReader,
      vests: VestSetReader,
      matches: MatchReader,
      events: MatchEventReader
    ) => new DescribeSession(rosters, setups, vests, matches, events, now),
  },
  {
    provide: CancelSession,
    inject: [SessionTransactionRunner, SESSION_LOCK, SESSION_CANCELER],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      canceler: SessionCanceler
    ) => new CancelSession(transactions, sessions, canceler, now),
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
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: OpenSessionsLock,
      registry: PlayerRegistry,
      recorder: AttendanceRecorder
    ) => new ChangeAttendance(transactions, sessions, registry, recorder, now),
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
      ATTENDANCE_WRITER,
      MATCH_READER,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      rosters: RosterReader,
      writer: AttendanceWriter,
      matches: MatchReader
    ) =>
      new PromoteFromQueue(
        transactions,
        sessions,
        rosters,
        writer,
        matches,
        now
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
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      pools: DrawPoolLoader,
      vests: VestSetReader,
      writer: DrawWriter
    ) => new SaveDraw(transactions, sessions, pools, vests, writer, now),
  },
  {
    provide: ReopenAttendance,
    inject: [SessionTransactionRunner, SESSION_LOCK, DRAW_WRITER],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      writer: DrawWriter
    ) => new ReopenAttendance(transactions, sessions, writer),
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
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      rosters: RosterReader,
      writer: SetupWriter,
      venues: VenueVests
    ) => new SaveSetup(transactions, sessions, rosters, writer, venues),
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
    provide: StartMatch,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      ROSTER_READER,
      MatchGoalkeepers,
      MATCH_READER,
      MATCH_WRITER,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      rosters: RosterReader,
      goalkeepers: MatchGoalkeepers,
      matches: MatchReader,
      writer: MatchWriter
    ) =>
      new StartMatch(
        transactions,
        sessions,
        rosters,
        goalkeepers,
        matches,
        writer,
        now
      ),
  },
  {
    provide: GetMatch,
    inject: [SESSION_FINDER, ROSTER_READER, MATCH_READER, MATCH_EVENT_READER],
    useFactory: (
      sessions: SessionFinder,
      rosters: RosterReader,
      matches: MatchReader,
      events: MatchEventReader
    ) => new GetMatch(sessions, rosters, matches, events, now),
  },
  {
    provide: ChangeMatchClock,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      MATCH_READER,
      MATCH_WRITER,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      matches: MatchReader,
      writer: MatchWriter
    ) => new ChangeMatchClock(transactions, sessions, matches, writer, now),
  },
  {
    provide: PauseMatch,
    inject: [ChangeMatchClock],
    useFactory: (clock: ChangeMatchClock) => new PauseMatch(clock),
  },
  {
    provide: ResumeMatch,
    inject: [ChangeMatchClock],
    useFactory: (clock: ChangeMatchClock) => new ResumeMatch(clock),
  },
  {
    provide: FinishMatch,
    inject: [
      SessionTransactionRunner,
      SESSION_LOCK,
      ROSTER_READER,
      MatchGoalkeepers,
      MATCH_READER,
      MATCH_EVENT_READER,
      MATCH_WRITER,
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      rosters: RosterReader,
      goalkeepers: MatchGoalkeepers,
      matches: MatchReader,
      events: MatchEventReader,
      writer: MatchWriter
    ) =>
      new FinishMatch(
        transactions,
        sessions,
        rosters,
        goalkeepers,
        matches,
        events,
        writer,
        now
      ),
  },
  {
    provide: LockedMatchLoader,
    inject: [SESSION_LOCK, MATCH_READER, MATCH_EVENT_READER],
    useFactory: (
      sessions: SessionLock,
      matches: MatchReader,
      events: MatchEventReader
    ) => new LockedMatchLoader(sessions, matches, events, now),
  },
  {
    provide: RecordEvent,
    inject: [SessionTransactionRunner, LockedMatchLoader, MATCH_EVENT_WRITER],
    useFactory: (
      transactions: TransactionRunner,
      matches: LockedMatchLoader,
      writer: MatchEventWriter
    ) => new RecordEvent(transactions, matches, writer),
  },
  {
    provide: SetAssist,
    inject: [SessionTransactionRunner, LockedMatchLoader, MATCH_EVENT_WRITER],
    useFactory: (
      transactions: TransactionRunner,
      matches: LockedMatchLoader,
      writer: MatchEventWriter
    ) => new SetAssist(transactions, matches, writer),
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
    ) =>
      new FollowPlayerStatus(transactions, sessions, registry, recorder, now),
  },
  {
    provide: ACCOUNT_GAMES,
    inject: [ACCOUNT_ATTENDANCE],
    useFactory: (attendance: AccountAttendance) =>
      new AccountInGames(attendance, now),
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
  ],
  providers: [
    SessionPresenter,
    ...adapters,
    ...useCases,
    ...attendanceUseCases,
    ...drawUseCases,
    ...setupUseCases,
    ...matchUseCases,
    ...offeredToOtherModules,
  ],
  exports: [PLAYER_GAMES, ACCOUNT_GAMES],
})
export class SessionsModule {}
