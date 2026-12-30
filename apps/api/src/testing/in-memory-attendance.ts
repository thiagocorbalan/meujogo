import { AsyncLocalStorage } from "node:async_hooks"
import { randomUUID } from "node:crypto"
import type { TransactionRunner } from "../kernel/transaction-runner.js"
import type { AccountAttendance } from "../modules/sessions/application/ports/account-attendance.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
  RosterTeam,
} from "../modules/sessions/application/ports/attendance-roster.js"
import type {
  AttendanceWriter,
  PlayerInSession,
  SavedAnswer,
} from "../modules/sessions/application/ports/attendance-writer.js"
import type {
  DrawWriter,
  NewDraw,
} from "../modules/sessions/application/ports/draw-writer.js"
import type {
  PlayerAttributes,
  PlayerAttributesReader,
} from "../modules/sessions/application/ports/player-attributes-reader.js"
import type {
  Injury,
  PlayerRef,
  PlayerRegistry,
} from "../modules/sessions/application/ports/player-registry.js"
import type { SessionFinder } from "../modules/sessions/application/ports/session-finder.js"
import type {
  OpenSessionsLock,
  SessionLock,
} from "../modules/sessions/application/ports/session-lock.js"
import type { VestSetReader } from "../modules/sessions/application/ports/vest-set-reader.js"
import type { SessionRef } from "../modules/sessions/application/session-ref.js"
import { hasNotStarted } from "../modules/sessions/domain/session-status.js"
import type { Session } from "../modules/sessions/domain/session.js"
import type { VestColor } from "../modules/sessions/domain/team-colors.js"

type StoredPlayer = Omit<RosterPlayer, "answer" | "queuePosition" | "teamId"> &
  PlayerAttributes & { groupId: string }
type StoredSession = Session & { groupId: string }
type StoredTeam = RosterTeam & { sessionId: string }
type StoredAnswer = PlayerInSession & SavedAnswer
type StoredMember = PlayerInSession & { teamId: string; leftAt: Date | null }
type StoredInjury = Injury & { releasedAt: Date | null }

interface Tables {
  sessions: StoredSession[]
  players: StoredPlayer[]
  answers: StoredAnswer[]
  teams: StoredTeam[]
  members: StoredMember[]
  injuries: StoredInjury[]
}

interface Transaction {
  release: (() => void) | null
  before: Tables | null
}

/** One transaction at a time holds the sessions, and undoes what it wrote when it fails. */
export class InMemoryAttendance
  implements
    TransactionRunner,
    SessionFinder,
    SessionLock,
    OpenSessionsLock,
    RosterReader,
    AttendanceWriter,
    PlayerRegistry,
    AccountAttendance,
    DrawWriter,
    PlayerAttributesReader,
    VestSetReader
{
  tables: Tables = {
    sessions: [],
    players: [],
    answers: [],
    teams: [],
    members: [],
    injuries: [],
  }
  /** The write that the database refuses. */
  failOn: "saveStatus" | "openInjury" | "saveDraw" | null = null
  vestSet: VestColor[] = [
    { name: "Amarelo", hex: "#F2C200", isDefault: true },
    { name: "Vermelho", hex: "#D93636", isDefault: true },
    { name: "Preto", hex: "#1C1426", isDefault: true },
  ]
  private readonly transactions = new AsyncLocalStorage<Transaction>()
  private turn: Promise<void> = Promise.resolve()

  async run<Result>(work: () => Promise<Result>): Promise<Result> {
    if (this.transactions.getStore()) return work()
    const transaction: Transaction = { release: null, before: null }
    try {
      return await this.transactions.run(transaction, work)
    } catch (error) {
      if (transaction.before) this.tables = transaction.before
      throw error
    } finally {
      transaction.release?.()
    }
  }

  async find({ groupId, sessionId }: SessionRef) {
    return (
      this.tables.sessions.find(
        (session) => session.groupId === groupId && session.id === sessionId
      ) ?? null
    )
  }

  async lock(ref: SessionRef): Promise<Session | null>
  async lock(ref: PlayerRef): Promise<string | null>
  async lock(ref: SessionRef | PlayerRef): Promise<Session | string | null> {
    if ("playerId" in ref && !("sessionId" in ref)) {
      return this.lockPlayer(
        ({ groupId, id }) => groupId === ref.groupId && id === ref.playerId
      )
    }
    await this.takeTurn()
    return this.find(ref as SessionRef)
  }

  async lockNotStarted(groupId: string) {
    await this.takeTurn()
    return this.tables.sessions.filter(
      (session) => session.groupId === groupId && hasNotStarted(session.status)
    )
  }

  async lockWithNotStarted({ groupId, sessionId }: SessionRef) {
    await this.takeTurn()
    return this.tables.sessions.filter(
      ({ id, status, ...session }) =>
        session.groupId === groupId &&
        (id === sessionId || hasNotStarted(status))
    )
  }

  async lockByAccount({
    groupId,
    userId,
  }: {
    groupId: string
    userId: string
  }) {
    return this.lockPlayer(
      (player) => player.groupId === groupId && player.userId === userId
    )
  }

  async read({ groupId, sessionId }: SessionRef): Promise<Roster> {
    const { players, teams, answers, members } = this.tables
    const isTheirs = (row: PlayerInSession, playerId: string) =>
      row.sessionId === sessionId && row.playerId === playerId
    return {
      players: players
        .filter((player) => player.groupId === groupId)
        .map((player) => {
          const answer = answers.find((row) => isTheirs(row, player.id))
          const member = members.find(
            (row) => isTheirs(row, player.id) && row.leftAt === null
          )
          return {
            ...player,
            answer: answer?.status ?? null,
            queuePosition: answer?.queuePosition ?? null,
            teamId: member?.teamId ?? null,
          }
        }),
      teams: teams.filter((team) => team.sessionId === sessionId),
    }
  }

  async saveAnswer(ref: PlayerInSession, answer: SavedAnswer) {
    await this.eraseAnswer(ref)
    const { groupId, sessionId, playerId } = ref
    const isTaken = this.tables.answers.some(
      (row) =>
        row.sessionId === sessionId &&
        row.queuePosition !== null &&
        row.queuePosition === answer.queuePosition
    )
    if (isTaken) throw new Error("Place of the queue already taken")
    this.tables.answers.push({ groupId, sessionId, playerId, ...answer })
  }

  async eraseAnswer(ref: PlayerInSession) {
    this.requireTurn()
    this.tables.answers = this.tables.answers.filter((row) => !isSame(row, ref))
  }

  async joinTeam(ref: PlayerInSession, teamId: string) {
    this.requireTurn()
    const { groupId, sessionId, playerId } = ref
    this.tables.members.push({
      groupId,
      sessionId,
      playerId,
      teamId,
      leftAt: null,
    })
  }

  async leaveTeam(ref: PlayerInSession, leftAt: Date) {
    this.requireTurn()
    this.tables.members = this.tables.members.map((row) =>
      isSame(row, ref) && row.leftAt === null ? { ...row, leftAt } : row
    )
  }

  async saveStatus(
    { groupId, playerId }: PlayerRef,
    registration: "active" | "injured"
  ) {
    this.requireTurn()
    if (this.failOn === "saveStatus") throw new Error("refused")
    this.tables.players = this.tables.players.map((player) =>
      player.groupId === groupId && player.id === playerId
        ? { ...player, registration }
        : player
    )
  }

  async openInjury({ groupId, playerId, sessionId, injuredAt }: Injury) {
    this.requireTurn()
    if (this.failOn === "openInjury") throw new Error("refused")
    const isOpen = this.tables.injuries.some(
      (row) => row.playerId === playerId && row.releasedAt === null
    )
    if (isOpen) return
    this.tables.injuries.push({
      groupId,
      playerId,
      sessionId,
      injuredAt,
      releasedAt: null,
    })
  }

  async releaseInjury({ playerId }: PlayerRef, releasedAt: Date) {
    this.requireTurn()
    this.tables.injuries = this.tables.injuries.map((row) =>
      row.playerId === playerId && row.releasedAt === null
        ? { ...row, releasedAt }
        : row
    )
  }

  async lockSessions(userId: string) {
    await this.takeTurn()
    const groupIds = this.playersOf(userId).map(({ groupId }) => groupId)
    return this.tables.sessions
      .filter(
        ({ groupId, status }) =>
          groupIds.includes(groupId) && hasNotStarted(status)
      )
      .map(({ id }) => id)
  }

  async erase(userId: string, sessionIds: readonly string[], leftAt: Date) {
    for (const { groupId, id: playerId } of this.playersOf(userId)) {
      for (const sessionId of sessionIds) {
        await this.leaveTeam({ groupId, sessionId, playerId }, leftAt)
        await this.eraseAnswer({ groupId, sessionId, playerId })
      }
    }
  }

  async readAttributes(groupId: string) {
    return new Map(
      this.tables.players
        .filter((player) => player.groupId === groupId)
        .map(({ id, skill, fieldPosition, pace }) => [
          id,
          { skill, fieldPosition, pace },
        ])
    )
  }

  async readVestSet() {
    return this.vestSet
  }

  async saveDraw(
    ref: SessionRef,
    { teams, queue }: NewDraw,
    { changedBy }: { changedBy: string }
  ) {
    await this.discardDraw(ref, changedBy)
    for (const [index, { playerIds, ...label }] of teams.entries()) {
      const id = randomUUID()
      this.tables.teams.push({ ...ref, ...label, id, position: index + 1 })
      for (const playerId of playerIds) {
        await this.joinTeam({ ...ref, playerId }, id)
      }
    }
    for (const [index, playerId] of queue.entries()) {
      const queuePosition = index + 1
      const answer = { status: "queued", queuePosition, changedBy } as const
      await this.saveAnswer({ ...ref, playerId }, answer)
    }
    this.replaceStatus(ref, "drawn")
    if (this.failOn === "saveDraw") throw new Error("refused")
  }

  async discardDraw({ sessionId, groupId }: SessionRef, changedBy: string) {
    this.requireTurn()
    const { teams, members, answers } = this.tables
    this.tables.teams = teams.filter((team) => team.sessionId !== sessionId)
    this.tables.members = members.filter((row) => row.sessionId !== sessionId)
    this.tables.answers = answers.map((row) =>
      row.sessionId === sessionId && row.status === "queued"
        ? { ...row, status: "confirmed", queuePosition: null, changedBy }
        : row
    )
    this.replaceStatus({ sessionId, groupId }, "preparing")
  }

  private replaceStatus({ sessionId }: SessionRef, status: Session["status"]) {
    this.tables.sessions = this.tables.sessions.map((session) =>
      session.id === sessionId ? { ...session, status } : session
    )
  }

  private playersOf(userId: string) {
    return this.tables.players.filter((player) => player.userId === userId)
  }

  private lockPlayer(isWanted: (player: StoredPlayer) => boolean) {
    this.requireTurn()
    return this.tables.players.find(isWanted)?.id ?? null
  }

  private async takeTurn(): Promise<void> {
    const transaction = this.transactions.getStore()
    if (!transaction) throw new Error("Locked outside a transaction")
    if (transaction.release) return
    const previous = this.turn
    this.turn = new Promise((resolve) => {
      transaction.release = resolve
    })
    await previous
    transaction.before = structuredClone(this.tables)
  }

  private requireTurn(): void {
    if (!this.transactions.getStore()?.release) {
      throw new Error("The sessions have to be locked first")
    }
  }
}

function isSame(row: PlayerInSession, ref: PlayerInSession): boolean {
  return (
    row.groupId === ref.groupId &&
    row.sessionId === ref.sessionId &&
    row.playerId === ref.playerId
  )
}
