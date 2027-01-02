import { beforeEach, describe, expect, it } from "vitest"
import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import type { OpenGames } from "../../../kernel/open-games.js"
import type {
  VenueRef,
  VenueVests,
  VestAddition,
} from "../../../kernel/venue-vests.js"
import {
  GoalkeepersLockedError,
  InvalidSetupError,
} from "../domain/session-errors.js"
import type { SessionStatus } from "../domain/session-status.js"
import type { Session } from "../domain/session.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
} from "./ports/attendance-roster.js"
import type { SessionLock } from "./ports/session-lock.js"
import type {
  LiveUpdates,
  SessionChange,
} from "../../../kernel/live-updates.js"
import type { Setup, SetupReader, SetupWriter } from "./ports/setup-store.js"
import { SaveSetup, type SaveSetupOrder } from "./save-setup.js"
import type { SessionRef } from "./session-ref.js"

const LIME = { name: "Lima", hex: "#AADD00" }

const teamOf = (id: string, colorName: string, position: number) => ({
  id,
  name: `Time ${colorName}`,
  colorName,
  colorHex: `#00000${String(position)}`,
  position,
  matchesBeforeCreation: null,
})

const KEEPER: RosterPlayer = {
  id: "keeper",
  userId: null,
  name: "Keeper",
  nickname: null,
  avatarKey: null,
  position: "goalkeeper",
  type: "regular",
  elo: 1200,
  registration: "active",
  answer: "confirmed",
  queuePosition: null,
  teamId: null,
}

/** The session "tonight" of "group_1", and the order of what is asked of the ports. */
class FakePorts
  implements
    SessionLock,
    RosterReader,
    SetupReader,
    SetupWriter,
    VenueVests,
    LiveUpdates,
    OpenGames
{
  readonly steps: string[] = []
  status: SessionStatus = "drawn"
  addition: VestAddition = "added"
  saved: Setup | null = null

  async run<Result>(work: () => Promise<Result>): Promise<Result> {
    this.steps.push("begin")
    try {
      const result = await work()
      this.steps.push("commit")
      return result
    } catch (error) {
      this.steps.push("rollback")
      throw error
    }
  }

  lock(groupId: string): Promise<void>
  lock(ref: SessionRef): Promise<Session | null>
  async lock(target: string | SessionRef): Promise<Session | null | void> {
    if (typeof target === "string") {
      this.steps.push(`lock venues of ${target}`)
      return
    }
    this.steps.push("lock session")
    const { groupId, sessionId } = target
    if (groupId !== "group_1" || sessionId !== "tonight") return null
    return this.session()
  }

  async read(): Promise<Roster> {
    const teams = [teamOf("team_1", "Azul", 1), teamOf("team_2", "Preto", 2)]
    return { players: [KEEPER], teams }
  }

  async readSetup() {
    return this.saved
  }

  publish({ groupId, sessionId, changes }: SessionChange) {
    this.steps.push(`publish ${changes.join()} of ${sessionId}, ${groupId}`)
  }

  playersChanged() {
    throw new Error("No player changes in the setup")
  }

  venueChanged({ groupId, venueId }: VenueRef) {
    this.steps.push(`publish ${venueId} of ${groupId}`)
  }

  async saveVests() {
    this.steps.push("save vests")
  }

  async saveSetup() {
    this.steps.push("save setup")
  }

  async savePlan() {
    this.steps.push("save plan")
  }

  async addExtra(
    ...[{ groupId, venueId }, { name }]: Parameters<VenueVests["addExtra"]>
  ) {
    this.steps.push(`add ${name} to ${venueId} of ${groupId}`)
    return this.addition
  }

  private session(): Session {
    return {
      id: "tonight",
      startsAt: new Date("2026-12-29T23:00:00Z"),
      status: this.status,
      matchFormat: "short",
      plannedMatches: 6,
      venue: { id: "arena", name: "Arena", address: null, mapsUrl: null },
      config: {
        fieldPlayersPerTeam: 4,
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
      },
    }
  }
}

let ports: FakePorts

beforeEach(() => {
  ports = new FakePorts()
})

const newVest = (addToVenue: boolean) => ({
  vests: [{ teamId: "team_1", ...LIME, addToVenue }],
})

const save = (extra: Partial<SaveSetupOrder> = {}) =>
  new SaveSetup(
    ...([ports, ports, ports, ports, ports, ports, ports, ports] as const)
  ).execute({
    groupId: "group_1",
    sessionId: "tonight",
    role: "moderator",
    matchFormat: "short",
    vests: [],
    firstMatch: { teamAId: "team_1", teamBId: "team_2" },
    goalkeepers: [{ slot: { side: "a" }, playerId: "keeper" }],
    ...extra,
  })

describe("SaveSetup (UC-10)", () => {
  it("locks the session and saves, without reaching the venue", async () => {
    await expect(save(newVest(false))).resolves.toMatchObject({ id: "tonight" })

    expect(ports.steps).toEqual([
      "begin",
      "lock session",
      "save vests",
      "save setup",
      "save plan",
      "commit",
      "publish teams of tonight, group_1",
    ])
  })

  it.each([
    ["nothing changes", {}, 0],
    [
      "the color is the one of the team",
      {
        vests: [
          {
            teamId: "team_1",
            name: "Azul",
            hex: "#000001",
            addToVenue: false,
          },
        ],
      },
      0,
    ],
    ["the color changes", newVest(false), 1],
    ["the goalkeeper leaves", { goalkeepers: [] }, 1],
    [
      "the goalkeeper changes side",
      { goalkeepers: [{ slot: { side: "b" }, playerId: "keeper" }] },
      1,
    ],
    [
      "the sides change",
      { firstMatch: { teamAId: "team_2", teamBId: "team_1" } },
      1,
    ],
  ] as const)(
    "tells who follows it only what is new: %s",
    async (_what, extra, expected) => {
      ports.saved = {
        firstMatch: { teamAId: "team_1", teamBId: "team_2" },
        goalkeepers: [
          { slot: { side: "a" }, playerId: "keeper", replacementId: undefined },
        ],
      }

      await save(extra)

      const published = ports.steps.filter((step) => step.startsWith("publish"))
      expect(published).toHaveLength(expected)
    }
  )

  it.each(["admin", "owner"] as const)(
    "locks the venues before the session when the %s keeps a color",
    async (role) => {
      await save({ role, ...newVest(true) })

      expect(ports.steps).toEqual([
        "begin",
        "lock venues of group_1",
        "lock session",
        "save vests",
        "save setup",
        "save plan",
        "add Lima to arena of group_1",
        "commit",
        "publish arena of group_1",
      ])
    }
  )

  it("does not let a moderator keep a color, and asks nothing", async () => {
    await expect(save(newVest(true))).rejects.toBeInstanceOf(ForbiddenError)

    expect(ports.steps).toEqual([])
  })

  it.each([
    { sessionId: "unknown" },
    { groupId: "group_2" },
    { goalkeepers: [{ slot: { side: "a" }, playerId: "stranger" }] },
  ] as const)("finds nothing outside the group: %j", async (extra) => {
    await expect(save(extra)).rejects.toBeInstanceOf(NotFoundError)

    expect(ports.steps).toEqual(["begin", "lock session", "rollback"])
  })

  it("writes nothing after the first match", async () => {
    ports.status = "in_progress"

    await expect(save()).rejects.toBeInstanceOf(GoalkeepersLockedError)

    expect(ports.steps).toEqual(["begin", "lock session", "rollback"])
  })

  it.each([
    ["name_taken", "vests.0.name"],
    ["vest_set_full", "vests.0.addToVenue"],
  ] as const)(
    "undoes the saved setup when the venue refuses with %s",
    async (refusal, field) => {
      ports.addition = refusal

      const error = await save({ role: "admin", ...newVest(true) }).catch(
        (reason: unknown) => reason
      )

      expect(error).toBeInstanceOf(InvalidSetupError)
      expect(error).toMatchObject({ field, reason: refusal })
      expect(ports.steps.slice(-4)).toEqual([
        "save setup",
        "save plan",
        "add Lima to arena of group_1",
        "rollback",
      ])
    }
  )

  it("points to the refused goalkeeper, whatever the order", async () => {
    const goalkeepers = [
      { slot: { side: "b" }, playerId: "keeper" },
      { slot: { side: "a" }, playerId: "keeper" },
    ] as const

    await expect(save({ goalkeepers })).rejects.toMatchObject({
      field: "goalkeepers.1.playerId",
      reason: "player_repeated",
    })
  })
})
