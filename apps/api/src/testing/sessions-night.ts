import type { INestApplication } from "@nestjs/common"
import { SENDER_ACCOUNT_HEADER } from "@meujogo/shared"
import type { AttendanceStatus } from "../modules/sessions/domain/attendance.js"
import type { SessionStatus } from "../modules/sessions/domain/session-status.js"
import type { SessionConfig } from "../modules/sessions/domain/session.js"
import { InMemoryAttendance } from "./in-memory-attendance.js"
import { openSessionsApp } from "./sessions-app.js"

const CONFIG: SessionConfig = {
  fieldPlayersPerTeam: 3,
  maxTeams: 3,
  sessionDurationMin: 60,
  matchDurationMin: 10,
  changeoverEnabled: false,
  changeoverMin: 2,
  goalkeeperMode: "fixed",
  rotationMode: "two_in_a_row",
  leftoverPolicy: "rotate_loser",
  assistsEnabled: true,
  drawMode: "balanced",
  eloKFactor: 32,
}

const VESTS = ["Amarelo", "Vermelho", "Preto"]

export const idOf = (number: number) =>
  `3f0c2b1e-8a4d-4c6f-9b7e-${String(number).padStart(12, "0")}`

export const STARTS_AT = new Date("2026-12-29T23:00:00Z")
export const NOON = new Date("2026-12-29T15:00:00Z")
export const TONIGHT = idOf(1)
export const ANOTHER_SESSION = idOf(2)
export const UNKNOWN_ID = "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e"

export type StoredPlayer = InMemoryAttendance["tables"]["players"][number]

/** The API over a group, "racha", with a session in preparation. */
export class SessionsNight {
  private nextId = 100

  private constructor(
    readonly store: InMemoryAttendance,
    readonly app: INestApplication,
    private readonly url: string
  ) {}

  static async open(): Promise<SessionsNight> {
    const store = new InMemoryAttendance()
    const { app, url } = await openSessionsApp(store)
    const night = new SessionsNight(store, app, url)
    night.schedule(TONIGHT)
    return night
  }

  close(): Promise<void> {
    return this.app.close()
  }

  newId(): string {
    return idOf(this.nextId++)
  }

  schedule(
    id: string,
    {
      status = "preparing",
      groupId = "racha",
    }: { status?: SessionStatus; groupId?: string } = {}
  ): void {
    this.store.tables.sessions.push({
      id,
      groupId,
      startsAt: STARTS_AT,
      status,
      matchFormat: "short",
      plannedMatches: 6,
      venue: { id: idOf(9), name: null, address: null, mapsUrl: null },
      config: CONFIG,
    })
  }

  /** Changes the session of tonight. */
  turnInto(status: SessionStatus, config: Partial<SessionConfig> = {}): void {
    const { tables } = this.store
    tables.sessions = tables.sessions.map((session) =>
      session.id === TONIGHT
        ? { ...session, status, config: { ...session.config, ...config } }
        : session
    )
  }

  /** Teams of three, two goalkeepers and one in the queue. */
  drawTeams(config: Partial<SessionConfig> = {}, teamCount = 3) {
    const { tables } = this.store
    this.turnInto("drawn", config)
    const teamIds = VESTS.slice(0, teamCount).map((name, index) => {
      const id = this.newId()
      tables.teams.push({
        id,
        sessionId: TONIGHT,
        name: `Time ${name}`,
        colorName: name,
        colorHex: "#1C1426",
        position: index + 1,
      })
      for (let place = 0; place < 3; place++) {
        const playerId = this.register(`${name} ${place}`)
        this.answered(playerId, "confirmed")
        tables.members.push({
          groupId: "racha",
          sessionId: TONIGHT,
          teamId: id,
          playerId,
          leftAt: null,
        })
      }
      return id
    })
    const keepers = ["Keeper 0", "Keeper 1"].map((name) => {
      const id = this.register(name, { position: "goalkeeper" })
      this.answered(id, "confirmed")
      return id
    })
    const queued = this.register("Queued")
    this.answered(queued, "queued", { queuePosition: 1 })
    return { teamIds, keepers, queued }
  }

  /** Of whom is in the team now. */
  membersOf(teamId: string): string[] {
    return this.store.tables.members
      .filter((row) => row.teamId === teamId && row.leftAt === null)
      .map(({ playerId }) => playerId)
  }

  answerOf(playerId: string, sessionId = TONIGHT): AttendanceStatus | null {
    const row = this.store.tables.answers.find(
      (answer) => answer.playerId === playerId && answer.sessionId === sessionId
    )
    return row?.status ?? null
  }

  registrationOf(playerId: string) {
    return this.store.tables.players.find(({ id }) => id === playerId)
      ?.registration
  }

  /** In the order of the queue. */
  queue(): string[] {
    return this.store.tables.answers
      .filter(({ sessionId, status }) => {
        return sessionId === TONIGHT && status === "queued"
      })
      .toSorted((a, b) => (a.queuePosition ?? 0) - (b.queuePosition ?? 0))
      .map(({ playerId }) => playerId)
  }

  /** With the standings of the preview, as who confirms it on the screen. */
  async closeSession(account = "ana") {
    const { body } = await this.send(account, "GET", "/closing-preview")
    const { standings } = body
    return this.send(account, "POST", "/close", { standings })
  }

  /** Adds one active player per name to the end of the queue. */
  enqueue(names: readonly string[], extra: Partial<StoredPlayer> = {}) {
    return names.map((name) => {
      const id = this.register(name, extra)
      this.answered(id, "queued", { queuePosition: this.queue().length + 1 })
      return id
    })
  }

  score(matchId: string, teamId: string): void {
    const [playerId = ""] = this.membersOf(teamId)
    this.store.tables.events.push({
      ...{ groupId: "racha", sessionId: TONIGHT, matchId },
      event: {
        ...({ type: "goal", clientEventId: this.newId(), minuteS: 1 } as const),
        ...{ teamId, playerId, relatedPlayerId: null },
        ...{ isPenalty: false, isVoided: false, voidedBy: null },
        ...{ recordedBy: "mila", replaces: null },
      },
    })
  }

  /** Starts and ends a match. Without a winner, it is a draw. */
  async play(
    [teamAId, teamBId]: readonly (string | undefined)[],
    winnerId?: string
  ): Promise<string> {
    const { status, body } = await this.send("mila", "POST", "/matches", {
      teamAId,
      teamBId,
    })
    if (status !== 201) throw new Error(`Not started: ${body.code}`)
    if (winnerId) this.score(body.id, winnerId)
    await this.send("ana", "POST", `/matches/${body.id}/finish`)
    return body.id
  }

  register(name: string, extra: Partial<StoredPlayer> = {}): string {
    const id = this.newId()
    this.store.tables.players.push({
      id,
      groupId: "racha",
      userId: null,
      name,
      nickname: null,
      avatarKey: null,
      position: "outfield",
      type: "regular",
      elo: 1200,
      registration: "active",
      skill: "medium",
      pace: "medium",
      fieldPosition: "midfield",
      ...extra,
    })
    return id
  }

  answered(
    playerId: string,
    status: AttendanceStatus,
    { sessionId = TONIGHT, queuePosition = null as number | null } = {}
  ): void {
    this.store.tables.answers.push({
      groupId: "racha",
      sessionId,
      playerId,
      status,
      queuePosition,
      changedBy: "ana",
    })
  }

  /** The account goes in the cookie, where `null` has no session, and says that it marked it. */
  async send(
    account: string | null,
    method: string,
    path: string,
    body?: unknown,
    {
      slug = "racha",
      sessionId = TONIGHT,
      sender = account,
    }: { slug?: string; sessionId?: string; sender?: string | null } = {}
  ) {
    const response = await fetch(
      `${this.url}/groups/${slug}/sessions/${sessionId}${path}`,
      {
        method,
        headers: {
          ...(account && { cookie: account }),
          ...(sender && { [SENDER_ACCOUNT_HEADER]: sender }),
          ...(body !== undefined && { "Content-Type": "application/json" }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }
    )
    return { status: response.status, body: JSON.parse(await response.text()) }
  }
}
