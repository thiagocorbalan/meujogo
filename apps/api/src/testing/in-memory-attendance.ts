import {
  SCORING_TYPES,
  type EloChange,
  type MatchEvent,
  type LeftoverMove,
  type ScoringEvent,
  type TeamStanding,
} from "@meujogo/engines"
import { AsyncLocalStorage } from "node:async_hooks"
import { randomUUID } from "node:crypto"
import type { SessionChange } from "../kernel/live-updates.js"
import type {
  AfterCommit,
  TransactionRunner,
} from "../kernel/transaction-runner.js"
import type { VenueVests } from "../kernel/venue-vests.js"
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
import type { ClosingReader } from "../modules/sessions/application/ports/closing-reader.js"
import type {
  DrawWriter,
  NewDraw,
} from "../modules/sessions/application/ports/draw-writer.js"
import type {
  GoalHistory,
  GoalTally,
} from "../modules/sessions/application/ports/goal-history.js"
import type {
  EventMinute,
  EventRecord,
  EventVoid,
  MatchEventReader,
  MatchEventWriter,
  StoredEvent,
} from "../modules/sessions/application/ports/match-event-store.js"
import type {
  MatchEnd,
  MatchReader,
  MatchRef,
  MatchWriter,
  NewMatch,
  Participation,
  ParticipationChanges,
  StaySeconds,
} from "../modules/sessions/application/ports/match-store.js"
import type { OpenGamesReader } from "../modules/sessions/application/ports/open-games-reader.js"
import type {
  PlayerAttributes,
  PlayerAttributesReader,
} from "../modules/sessions/application/ports/player-attributes-reader.js"
import type {
  Injury,
  PlayerRef,
  PlayerRegistry,
} from "../modules/sessions/application/ports/player-registry.js"
import type {
  QueueFormedTeam,
  RotationReader,
  RotationWriter,
} from "../modules/sessions/application/ports/rotation-store.js"
import type { SessionFinder } from "../modules/sessions/application/ports/session-finder.js"
import type {
  OpenSessionsLock,
  SessionLock,
} from "../modules/sessions/application/ports/session-lock.js"
import type {
  SessionResultReader,
  SessionResultWriter,
} from "../modules/sessions/application/ports/session-result-store.js"
import type {
  Setup,
  SetupReader,
  SetupWriter,
  TeamVest,
} from "../modules/sessions/application/ports/setup-store.js"
import type { VestSetReader } from "../modules/sessions/application/ports/vest-set-reader.js"
import type { SessionRef } from "../modules/sessions/application/session-ref.js"
import { MatchInProgressError } from "../modules/sessions/domain/match-errors.js"
import {
  openMatchOf,
  type Match,
  type MatchPause,
} from "../modules/sessions/domain/match.js"
import type { MatchPlan } from "../modules/sessions/domain/match-plan.js"
import { SessionInProgressError } from "../modules/sessions/domain/session-errors.js"
import {
  OPEN_STATUSES,
  hasNotStarted,
} from "../modules/sessions/domain/session-status.js"
import type { Session } from "../modules/sessions/domain/session.js"
import type { SquadRecord } from "../modules/sessions/domain/squad-record.js"
import type { VestColor } from "../modules/sessions/domain/team-colors.js"
import { KeepSessionVests } from "../modules/venues/application/keep-session-vests.js"
import type { GroupVenues } from "../modules/venues/application/ports/venue-repository.js"
import type { VenueChanges, Vest } from "../modules/venues/domain/venue.js"

type StoredPlayer = Omit<RosterPlayer, "answer" | "queuePosition" | "teamId"> &
  PlayerAttributes & {
    groupId: string
    attributesRatedAt?: Date
    removedAt?: Date
  }
type StoredSession = Session & {
  groupId: string
  closedAt?: Date
  championPhotoKey?: string
}
type StoredTeam = Omit<RosterTeam, "matchesBeforeCreation"> &
  Partial<RosterTeam> & { sessionId: string }
type StoredAnswer = PlayerInSession & SavedAnswer
type StoredMember = PlayerInSession & { teamId: string; leftAt: Date | null }
type StoredInjury = Injury & { releasedAt: Date | null }

type StoredMatch = Omit<Match, "queueTeamId" | "endedBy"> &
  Partial<Match> &
  SessionRef
type StoredParticipation = Participation & MatchRef
type StoredMove = LeftoverMove & MatchRef
type EventRow = MatchRef & { event: StoredEvent; squad?: SquadRecord }

interface Tables {
  sessions: StoredSession[]
  players: StoredPlayer[]
  answers: StoredAnswer[]
  teams: StoredTeam[]
  members: StoredMember[]
  injuries: StoredInjury[]
  setups: (SessionRef & Setup)[]
  matches: StoredMatch[]
  participations: StoredParticipation[]
  events: EventRow[]
  moves: StoredMove[]
  /** Of the sessions that are closed. */
  tallies: GoalTally[]
  standings: (SessionRef & { standing: TeamStanding })[]
  eloChanges: (SessionRef & { change: EloChange })[]
  /** Of the only venue. */
  vestSet: Vest[]
}

interface Transaction {
  release: (() => void) | null
  before: Tables | null
  holdsVenues: boolean
  effects: (() => void)[]
}

/** One transaction at a time holds the sessions, and undoes what it wrote when it fails. */
export class InMemoryAttendance
  implements
    TransactionRunner,
    AfterCommit,
    SessionFinder,
    SessionLock,
    OpenSessionsLock,
    OpenGamesReader,
    RosterReader,
    AttendanceWriter,
    PlayerRegistry,
    AccountAttendance,
    DrawWriter,
    PlayerAttributesReader,
    VestSetReader,
    SetupReader,
    SetupWriter,
    MatchReader,
    MatchWriter,
    MatchEventReader,
    MatchEventWriter,
    RotationReader,
    RotationWriter,
    GoalHistory,
    SessionResultReader,
    SessionResultWriter,
    ClosingReader
{
  tables: Tables = {
    sessions: [],
    players: [],
    answers: [],
    teams: [],
    members: [],
    injuries: [],
    setups: [],
    matches: [],
    participations: [],
    events: [],
    moves: [],
    tallies: [],
    standings: [],
    eloChanges: [],
    vestSet: [
      { name: "Amarelo", hex: "#F2C200", isDefault: true },
      { name: "Vermelho", hex: "#D93636", isDefault: true },
      { name: "Preto", hex: "#1C1426", isDefault: true },
    ],
  }
  /** The write that the database refuses. */
  failOn:
    | "saveStatus"
    | "openInjury"
    | "saveDraw"
    | "saveSetup"
    | "startMatch"
    | "discardDraw"
    | "joinTeam"
    | "savePause"
    | "endMatch"
    | "settleMatch"
    | "askTiebreak"
    | "reopenMatch"
    | "saveQueueTeam"
    | "saveMoves"
    | "recordEvent"
    | "saveParticipations"
    | "saveAnswer"
    | "saveAssist"
    | "correctMinutes"
    | "voidEvent"
    | "saveStandings"
    | "saveElo"
    | "applyElo"
    | "closeSession"
    | null = null
  accountNames: Record<string, string> = {}
  /** What reached who follows the sessions. */
  published: SessionChange[] = []
  /** Offered by the module of the venues. */
  readonly venueVests: VenueVests = this.keepVests()
  private readonly transactions = new AsyncLocalStorage<Transaction>()
  private turn: Promise<void> = Promise.resolve()

  async run<Result>(work: () => Promise<Result>): Promise<Result> {
    if (this.transactions.getStore()) return work()
    const transaction: Transaction = {
      release: null,
      before: null,
      holdsVenues: false,
      effects: [],
    }
    try {
      const result = await this.transactions.run(transaction, work)
      for (const effect of transaction.effects) effect()
      return result
    } catch (error) {
      if (transaction.before) this.tables = transaction.before
      throw error
    } finally {
      transaction.release?.()
    }
  }

  afterCommit(effect: () => void) {
    const transaction = this.transactions.getStore()
    if (transaction) transaction.effects.push(effect)
    else effect()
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

  async lockOpen(groupId: string) {
    await this.takeTurn()
    return this.openOf(groupId)
  }

  async listOpen(groupId: string) {
    return this.openOf(groupId).map(({ id, status, venue }) => ({
      id,
      status,
      venueId: venue.id,
    }))
  }

  private openOf(groupId: string) {
    return this.tables.sessions.filter(
      (session) =>
        session.groupId === groupId &&
        OPEN_STATUSES.some((status) => status === session.status)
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

  async lockAll() {
    this.requireTurn()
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
      teams: teams
        .filter((team) => team.sessionId === sessionId)
        .map((team) => ({ matchesBeforeCreation: null, ...team })),
    }
  }

  async saveAnswer(ref: PlayerInSession, answer: SavedAnswer) {
    this.removeAnswer(ref)
    const { groupId, sessionId, playerId } = ref
    const isTaken = this.tables.answers.some(
      (row) =>
        row.sessionId === sessionId &&
        row.queuePosition !== null &&
        row.queuePosition === answer.queuePosition
    )
    if (isTaken) throw new Error("Place of the queue already taken")
    this.tables.answers.push({ groupId, sessionId, playerId, ...answer })
    if (this.failOn === "saveAnswer") throw new Error("refused")
  }

  async eraseAnswer(ref: PlayerInSession) {
    this.removeAnswer(ref)
    this.tables.setups = this.tables.setups.map((setup) =>
      setup.groupId === ref.groupId && setup.sessionId === ref.sessionId
        ? {
            ...setup,
            goalkeepers: setup.goalkeepers.filter(
              ({ playerId, replacementId }) =>
                ![playerId, replacementId].includes(ref.playerId)
            ),
          }
        : setup
    )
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
    if (this.failOn === "joinTeam") throw new Error("refused")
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

  async eraseInjury({ playerId, sessionId, injuredAt }: Injury) {
    this.requireTurn()
    const isIt = (row: StoredInjury) =>
      row.playerId === playerId &&
      row.sessionId === sessionId &&
      row.injuredAt.getTime() === injuredAt.getTime()
    const erased = this.tables.injuries.find(isIt)
    this.tables.injuries = this.tables.injuries.filter((row) => !isIt(row))
    return erased?.releasedAt === null
  }

  async releaseInjury({ playerId }: PlayerRef, releasedAt: Date) {
    this.requireTurn()
    this.tables.injuries = this.tables.injuries.map((row) =>
      row.playerId === playerId && row.releasedAt === null
        ? { ...row, releasedAt }
        : row
    )
  }

  async lockOpenSessions(userId: string) {
    await this.takeTurn()
    const groupIds = this.playersOf(userId).map(({ groupId }) => groupId)
    return this.tables.sessions
      .filter(
        ({ groupId, status }) =>
          groupIds.includes(groupId) &&
          (hasNotStarted(status) || status === "in_progress")
      )
      .map(({ id, groupId, status }) => ({ id, groupId, status }))
  }

  async hasPlace(userId: string, sessionIds: readonly string[]) {
    const playerIds = this.playersOf(userId).map(({ id }) => id)
    return this.tables.answers.some(
      ({ sessionId, playerId, status }) =>
        sessionIds.includes(sessionId) &&
        playerIds.includes(playerId) &&
        ["confirmed", "queued"].includes(status)
    )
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

  async readVestSet(): Promise<readonly VestColor[]> {
    return this.tables.vestSet
  }

  async readSetup({ groupId, sessionId }: SessionRef): Promise<Setup | null> {
    const found = this.tables.setups.find(
      (setup) => setup.groupId === groupId && setup.sessionId === sessionId
    )
    if (!found) return null
    const { firstMatch, goalkeepers } = found
    return { firstMatch, goalkeepers }
  }

  async saveVests({ sessionId }: SessionRef, vests: readonly TeamVest[]) {
    this.requireTurn()
    this.tables.teams = this.tables.teams.map((team) => {
      const vest = vests.find(({ teamId }) => teamId === team.id)
      if (!vest || team.sessionId !== sessionId) return team
      const { name, colorName, colorHex } = vest
      return { ...team, name, colorName, colorHex }
    })
  }

  async saveSetup({ groupId, sessionId }: SessionRef, setup: Setup) {
    this.requireTurn()
    this.eraseSetup(sessionId)
    this.tables.setups.push({ groupId, sessionId, ...setup })
    if (this.failOn === "saveSetup") throw new Error("refused")
  }

  async savePlan(
    { sessionId }: SessionRef,
    { matchFormat, plannedMatches }: MatchPlan
  ) {
    this.requireTurn()
    this.tables.sessions = this.tables.sessions.map((session) =>
      session.id === sessionId
        ? { ...session, matchFormat, plannedMatches }
        : session
    )
  }

  async saveDraw(
    ref: SessionRef,
    { teams, queue }: NewDraw,
    plan: MatchPlan,
    { changedBy }: { changedBy: string }
  ) {
    await this.discardDraw(ref, plan, changedBy)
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

  async discardDraw(
    { sessionId, groupId }: SessionRef,
    plan: MatchPlan,
    changedBy: string
  ) {
    this.requireTurn()
    this.eraseSetup(sessionId)
    await this.savePlan({ sessionId, groupId }, plan)
    const { teams, members, answers } = this.tables
    this.tables.teams = teams.filter((team) => team.sessionId !== sessionId)
    this.tables.members = members.filter((row) => row.sessionId !== sessionId)
    this.tables.answers = answers.map((row) =>
      row.sessionId === sessionId && row.status === "queued"
        ? { ...row, status: "confirmed", queuePosition: null, changedBy }
        : row
    )
    this.replaceStatus({ sessionId, groupId }, "preparing")
    if (this.failOn === "discardDraw") throw new Error("refused")
  }

  async listMatches({ groupId, sessionId }: SessionRef) {
    return this.tables.matches
      .filter(
        (match) => match.groupId === groupId && match.sessionId === sessionId
      )
      .map((match) => ({ queueTeamId: null, endedBy: null, ...match }))
  }

  async findMatch({ matchId, ...ref }: MatchRef) {
    const matches = await this.listMatches(ref)
    return matches.find(({ id }) => id === matchId) ?? null
  }

  async listParticipations(ref: MatchRef) {
    return this.tables.participations
      .filter((row) => isOfMatch(row, ref))
      .toSorted((a, b) => a.enteredAtS - b.enteredAtS)
  }

  async startSession({ groupId, sessionId }: SessionRef) {
    this.requireTurn()
    const isAnotherOneRunning = this.tables.sessions.some(
      (session) =>
        session.groupId === groupId &&
        session.id !== sessionId &&
        session.status === "in_progress"
    )
    if (isAnotherOneRunning) throw new SessionInProgressError()
    this.replaceStatus({ groupId, sessionId }, "in_progress")
  }

  async startMatch(
    { groupId, sessionId }: SessionRef,
    { participants, ...match }: NewMatch
  ) {
    this.requireTurn()
    const ref = { groupId, sessionId }
    if (openMatchOf(await this.listMatches(ref))) {
      throw new MatchInProgressError()
    }
    const id = randomUUID()
    this.tables.matches.push({
      ...ref,
      ...match,
      id,
      status: "in_progress",
      advancingTeamId: null,
      endedAt: null,
      pauses: [],
    })
    this.tables.participations.push(
      ...participants.map((participant) => ({
        ...ref,
        ...participant,
        id: randomUUID(),
        matchId: id,
        enteredAtS: 0,
        leftAtS: null,
      }))
    )
    if (this.failOn === "startMatch") throw new Error("refused")
    return id
  }

  async savePause(ref: MatchRef, pause: MatchPause) {
    const match = await this.findMatch(ref)
    if (!match) return
    this.changeMatch(ref, {
      pauses: [
        ...match.pauses.filter(
          ({ clientEventId }) => clientEventId !== pause.clientEventId
        ),
        pause,
      ],
    })
    if (this.failOn === "savePause") throw new Error("refused")
  }

  async endMatch(ref: MatchRef, { endedBy, ...end }: MatchEnd) {
    const accountName = this.accountNames[endedBy] ?? ""
    this.changeMatch(ref, { ...end, endedBy: { userId: endedBy, accountName } })
    if (this.failOn === "endMatch") throw new Error("refused")
  }

  async settleMatch(ref: MatchRef, advancingTeamId: string | null) {
    this.changeMatch(ref, { status: "finished", advancingTeamId })
    if (this.failOn === "settleMatch") throw new Error("refused")
  }

  async askTiebreak(ref: MatchRef) {
    this.changeMatch(ref, {
      status: "awaiting_tiebreak",
      advancingTeamId: null,
    })
    if (this.failOn === "askTiebreak") throw new Error("refused")
  }

  async reopenMatch(ref: MatchRef) {
    this.changeMatch(ref, {
      status: "in_progress",
      endedAt: null,
      endedBy: null,
    })
    if (this.failOn === "reopenMatch") throw new Error("refused")
  }

  async listMoves(ref: MatchRef) {
    return this.tables.moves
      .filter((row) => isOfMatch(row, ref))
      .map(({ teamId, playerInId, playerOutId }) => ({
        teamId,
        playerInId,
        playerOutId,
      }))
  }

  async saveQueueTeam(ref: MatchRef, queueTeamId: string | null) {
    this.changeMatch(ref, { queueTeamId })
    if (this.failOn === "saveQueueTeam") throw new Error("refused")
  }

  async saveMoves(
    { groupId, sessionId, matchId }: MatchRef,
    moves: readonly LeftoverMove[]
  ) {
    this.requireTurn()
    this.tables.moves.push(
      ...moves.map((move) => ({ groupId, sessionId, matchId, ...move }))
    )
    if (this.failOn === "saveMoves") throw new Error("refused")
  }

  async createTeam({ sessionId }: SessionRef, team: QueueFormedTeam) {
    this.requireTurn()
    const id = randomUUID()
    this.tables.teams.push({ ...team, id, sessionId })
    return id
  }

  async saveParticipations(
    { groupId, sessionId, matchId }: MatchRef,
    { removedIds, changed, entered }: ParticipationChanges
  ) {
    this.requireTurn()
    const rows = this.tables.participations
      .filter(({ id }) => !removedIds.includes(id))
      .map((row) => ({ ...row, ...changed.find(({ id }) => id === row.id) }))
    rows.push(
      ...entered.map(({ playerId, teamId, role, enteredAtS }) => ({
        ...{ groupId, sessionId, matchId, id: randomUUID() },
        ...{ playerId, teamId, role, enteredAtS, leftAtS: null },
      }))
    )
    requirePossible(rows)
    this.tables.participations = rows
    if (this.failOn === "saveParticipations") throw new Error("refused")
  }

  async correctStays(ref: MatchRef, stays: readonly StaySeconds[]) {
    this.requireTurn()
    const rows = this.tables.participations.map((row) =>
      isOfMatch(row, ref)
        ? { ...row, ...stays.find(({ id }) => id === row.id) }
        : row
    )
    requirePossible(rows)
    this.tables.participations = rows
  }

  async closeParticipations({ matchId }: MatchRef, leftAtS: number) {
    this.requireTurn()
    this.tables.participations = this.tables.participations.map((row) =>
      row.matchId === matchId && row.leftAtS === null
        ? { ...row, leftAtS: Math.max(row.enteredAtS, leftAtS) }
        : row
    )
  }

  async listEvents(ref: MatchRef) {
    return this.tables.events
      .filter((row) => isOfMatch(row, ref))
      .map(({ event }) => event)
  }

  async listScoringEvents(ref: SessionRef) {
    const events = new Map<string, ScoringEvent[]>()
    for (const { id: matchId } of await this.listMatches(ref)) {
      const recorded = await this.listEvents({ ...ref, matchId })
      events.set(
        matchId,
        recorded.flatMap(({ type, teamId, isVoided }) => {
          const scoring = SCORING_TYPES.find((known) => known === type)
          return scoring && !isVoided ? [{ type: scoring, teamId }] : []
        })
      )
    }
    return events
  }

  async hasEvent(ref: SessionRef, eventId: string) {
    return this.tables.events.some(
      ({ groupId, sessionId, event }) =>
        groupId === ref.groupId &&
        sessionId === ref.sessionId &&
        event.clientEventId === eventId
    )
  }

  async readSquadRecord(ref: MatchRef, eventId: string) {
    const found = this.tables.events.find(
      (row) => isOfMatch(row, ref) && row.event.clientEventId === eventId
    )
    return found?.squad ?? null
  }

  async recordEvent(
    ref: MatchRef,
    event: MatchEvent,
    { recordedBy, replaces, squad }: EventRecord
  ) {
    this.requireTurn()
    const { groupId, sessionId, matchId } = ref
    const isRepeated = (await this.listEvents(ref)).some(
      ({ clientEventId }) => clientEventId === event.clientEventId
    )
    if (isRepeated) return
    this.tables.events.push({
      groupId,
      sessionId,
      matchId,
      event: {
        ...event,
        recordedBy,
        replaces: replaces ?? null,
        voidedBy: null,
      },
      ...(squad && { squad }),
    })
    if (this.failOn === "recordEvent") throw new Error("refused")
  }

  async voidEvent(ref: MatchRef, eventId: string, { voidedBy }: EventVoid) {
    this.requireTurn()
    this.tables.events = this.tables.events.map((row) =>
      isOfMatch(row, ref) &&
      row.event.clientEventId === eventId &&
      !row.event.isVoided
        ? { ...row, event: { ...row.event, isVoided: true, voidedBy } }
        : row
    )
    if (this.failOn === "voidEvent") throw new Error("refused")
  }

  async correctMinutes(ref: MatchRef, minutes: readonly EventMinute[]) {
    this.requireTurn()
    this.tables.events = this.tables.events.map((row) => {
      const corrected = minutes.find(
        ({ clientEventId }) => clientEventId === row.event.clientEventId
      )
      return corrected && isOfMatch(row, ref)
        ? { ...row, event: { ...row.event, minuteS: corrected.minuteS } }
        : row
    })
    if (this.failOn === "correctMinutes") throw new Error("refused")
  }

  async saveAssist(ref: MatchRef, goalEventId: string, assistPlayerId: string) {
    this.requireTurn()
    this.tables.events = this.tables.events.map((row) =>
      isOfMatch(row, ref) &&
      row.event.type === "goal" &&
      row.event.clientEventId === goalEventId
        ? { ...row, event: { ...row.event, relatedPlayerId: assistPlayerId } }
        : row
    )
    if (this.failOn === "saveAssist") throw new Error("refused")
  }

  async listTallies() {
    return this.tables.tallies
  }

  async listStays(ref: SessionRef) {
    return this.tables.participations
      .filter((row) => isOfSession(row, ref))
      .map(({ matchId, playerId, teamId, role, enteredAtS }) => ({
        ...{ matchId, playerId, teamId, role, enteredAtS },
      }))
  }

  async listUnratedIds(groupId: string) {
    return new Set(
      this.tables.players
        .filter((player) => player.groupId === groupId)
        .filter((player) => !player.attributesRatedAt && !player.removedAt)
        .map(({ id }) => id)
    )
  }

  async findPhotoKey({ groupId, sessionId }: SessionRef) {
    const session = this.tables.sessions.find(
      (row) => row.id === sessionId && row.groupId === groupId
    )
    return session?.championPhotoKey ?? null
  }

  async findResult(ref: SessionRef) {
    const { sessions, standings, eloChanges } = this.tables
    const closed = sessions.find(
      ({ id, groupId, status }) =>
        id === ref.sessionId && groupId === ref.groupId && status === "closed"
    )
    if (!closed?.closedAt) return null
    return {
      closedAt: closed.closedAt,
      standings: standings
        .filter((row) => isOfSession(row, ref))
        .map(({ standing }) => standing),
      elo: eloChanges
        .filter((row) => isOfSession(row, ref))
        .map(({ change }) => change),
    }
  }

  async saveStandings(
    { groupId, sessionId }: SessionRef,
    standings: readonly TeamStanding[]
  ) {
    this.requireTurn()
    this.tables.standings.push(
      ...standings.map((standing) => ({ groupId, sessionId, standing }))
    )
    if (this.failOn === "saveStandings") throw new Error("refused")
  }

  async saveElo(
    { groupId, sessionId }: SessionRef,
    changes: readonly EloChange[]
  ) {
    this.requireTurn()
    this.tables.eloChanges.push(
      ...changes.map((change) => ({ groupId, sessionId, change }))
    )
    if (this.failOn === "saveElo") throw new Error("refused")
  }

  async applyElo(ref: SessionRef) {
    this.requireTurn()
    const elos = new Map(
      this.tables.eloChanges
        .filter((row) => isOfSession(row, ref))
        .map(({ change }) => [change.playerId, change.after])
    )
    this.tables.players = this.tables.players.map((player) => ({
      ...player,
      elo: elos.get(player.id) ?? player.elo,
    }))
    if (this.failOn === "applyElo") throw new Error("refused")
  }

  async closeSession({ sessionId }: SessionRef, closedAt: Date) {
    this.requireTurn()
    this.tables.sessions = this.tables.sessions.map((session) =>
      session.id === sessionId
        ? { ...session, status: "closed", closedAt }
        : session
    )
    if (this.failOn === "closeSession") throw new Error("refused")
  }

  private changeMatch({ matchId }: MatchRef, change: Partial<Match>) {
    this.requireTurn()
    this.tables.matches = this.tables.matches.map((match) =>
      match.id === matchId ? { ...match, ...change } : match
    )
  }

  private removeAnswer(ref: PlayerInSession) {
    this.requireTurn()
    this.tables.answers = this.tables.answers.filter((row) => !isSame(row, ref))
  }

  private eraseSetup(sessionId: string) {
    this.tables.setups = this.tables.setups.filter(
      (setup) => setup.sessionId !== sessionId
    )
  }

  private keepVests(): VenueVests {
    const change = async <Result>(
      _groupId: string,
      work: (venues: GroupVenues) => Promise<Result>
    ): Promise<Result> => {
      this.holdVenues()
      const venue = {
        id: "",
        name: null,
        address: null,
        mapsUrl: null,
        isDefault: true,
        archivedAt: null,
      }
      const venues: Partial<GroupVenues> = {
        find: async (id) => ({ ...venue, id, vestSet: this.tables.vestSet }),
        update: async (id, { vestSet = [] }: VenueChanges) => {
          this.tables.vestSet = [...vestSet]
          return { ...venue, id, vestSet }
        },
      }
      return work(venues as GroupVenues)
    }
    return new KeepSessionVests({ change })
  }

  private holdVenues(): void {
    const transaction = this.transactions.getStore()
    if (!transaction) throw new Error("Locked outside a transaction")
    if (transaction.release && !transaction.holdsVenues) {
      throw new Error("The venues have to be locked before the sessions")
    }
    transaction.holdsVenues = true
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

function isOfSession(row: SessionRef, ref: SessionRef): boolean {
  return row.groupId === ref.groupId && row.sessionId === ref.sessionId
}

function isOfMatch(row: MatchRef, ref: MatchRef): boolean {
  return (
    row.groupId === ref.groupId &&
    row.sessionId === ref.sessionId &&
    row.matchId === ref.matchId
  )
}

/** As the checks of the table do. */
function requirePossible(rows: readonly StoredParticipation[]): void {
  const open = rows
    .filter(({ leftAtS }) => leftAtS === null)
    .map(({ matchId, playerId }) => `${matchId} ${playerId}`)
  const isTwiceOnField = new Set(open).size < open.length
  const leavesBefore = rows.some(
    ({ enteredAtS, leftAtS }) => leftAtS !== null && leftAtS < enteredAtS
  )
  if (isTwiceOnField || leavesBefore) throw new Error("Impossible stay")
}

function isSame(row: PlayerInSession, ref: PlayerInSession): boolean {
  return (
    row.groupId === ref.groupId &&
    row.sessionId === ref.sessionId &&
    row.playerId === ref.playerId
  )
}
