import { Global, Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { ACCOUNT_GAMES } from "../../kernel/account-games.js"
import { PLAYER_GAMES } from "../../kernel/player-games.js"
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from "../../kernel/transaction-runner.js"
import { AnswerMyAttendance } from "./application/answer-my-attendance.js"
import { AttendanceRecorder } from "./application/attendance-recorder.js"
import { CancelAccountAttendance } from "./application/cancel-account-attendance.js"
import { CancelSession } from "./application/cancel-session.js"
import { ChangeAttendance } from "./application/change-attendance.js"
import { CreateSession } from "./application/create-session.js"
import { FollowPlayerStatus } from "./application/follow-player-status.js"
import { GetAttendance } from "./application/get-attendance.js"
import { GetCurrentSession } from "./application/get-current-session.js"
import { GetSession } from "./application/get-session.js"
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
import { PromoteFromQueue } from "./application/promote-from-queue.js"
import { SetPlayerAttendance } from "./application/set-player-attendance.js"
import { DrizzleAccountAttendance } from "./infrastructure/drizzle-account-attendance.js"
import { DrizzleAttendance } from "./infrastructure/drizzle-attendance.js"
import { DrizzlePlayerRegistry } from "./infrastructure/drizzle-player-registry.js"
import { DrizzleSessionReader } from "./infrastructure/drizzle-session-reader.js"
import { DrizzleSessionScheduler } from "./infrastructure/drizzle-session-scheduler.js"
import { DrizzleSessionWriter } from "./infrastructure/drizzle-session-writer.js"
import { SessionTransactionRunner } from "./infrastructure/session-transaction-runner.js"
import { AttendanceController } from "./presentation/attendance.controller.js"
import { SessionsController } from "./presentation/sessions.controller.js"

const now = () => new Date()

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
    inject: [SESSION_FINDER, ROSTER_READER],
    useFactory: (sessions: SessionFinder, rosters: RosterReader) =>
      new GetAttendance(sessions, rosters, now),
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
    ],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      rosters: RosterReader,
      writer: AttendanceWriter
    ) => new PromoteFromQueue(transactions, sessions, rosters, writer, now),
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
    inject: [SessionTransactionRunner, ACCOUNT_ATTENDANCE],
    useFactory: (
      transactions: TransactionRunner,
      attendance: AccountAttendance
    ) => new CancelAccountAttendance(transactions, attendance, now),
  },
]

@Global()
@Module({
  controllers: [SessionsController, AttendanceController],
  providers: [
    ...adapters,
    ...useCases,
    ...attendanceUseCases,
    ...offeredToOtherModules,
  ],
  exports: [PLAYER_GAMES, ACCOUNT_GAMES],
})
export class SessionsModule {}
