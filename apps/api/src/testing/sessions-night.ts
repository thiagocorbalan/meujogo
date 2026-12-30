import type { INestApplication } from "@nestjs/common"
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

  /** The account goes in the cookie, and `null` has no session. */
  async send(
    account: string | null,
    method: string,
    path: string,
    body?: unknown,
    { slug = "racha", sessionId = TONIGHT } = {}
  ) {
    const response = await fetch(
      `${this.url}/groups/${slug}/sessions/${sessionId}${path}`,
      {
        method,
        headers: {
          ...(account && { cookie: account }),
          ...(body !== undefined && { "Content-Type": "application/json" }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }
    )
    return { status: response.status, body: JSON.parse(await response.text()) }
  }
}
