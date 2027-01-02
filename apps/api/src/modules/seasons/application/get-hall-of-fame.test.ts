import { describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { SeasonPlayer } from "../domain/season-player.js"
import type { Season, SeasonRef } from "../domain/season.js"
import { GetHallOfFame } from "./get-hall-of-fame.js"
import type {
  ChampionPlayer,
  ChampionTeam,
  ClosedSession,
} from "./ports/hall-of-fame-reader.js"
import type { SeasonSnapshot } from "./ports/season-snapshot-store.js"

const seasonOf = (id: string, status: Season["status"]): Season => ({
  ...{ id, name: id, startsOn: `${id}-01-10`, status, closedSessions: 2 },
  endsOn: status === "open" ? null : `${id}-12-20`,
})

/** By name, which is not the order of the ids. */
const PLAYERS = ["zeca", "ana", "bia"].map((id): SeasonPlayer => ({
  ...{ id, userId: null, name: id, nickname: null, avatarKey: null },
  ...{ position: "outfield", type: "regular", status: "active", elo: 1200 },
}))

const teamOf = (sessionId: string, id: string): ChampionTeam => ({
  ...{ sessionId, id, name: `Time ${id}` },
  ...{ colorName: id, colorHex: "#000000" },
})

const snapshotOf = (playerId: string, isChampion: boolean): SeasonSnapshot => ({
  ...{ playerId, isChampion, elo: 1200, points: 3, matches: 1, wins: 1 },
  ...{ draws: 0, losses: 0, goals: 0, assists: 0 },
  ...{ position: isChampion ? 1 : 3, positionWithGuests: 1 },
})

const sessionOn = (
  id: string,
  day: string,
  championPhotoKey: string | null = null
): ClosedSession => ({
  ...{ id, startsAt: new Date(`${day}T23:00:00Z`), championPhotoKey },
})

class InMemoryHall {
  readonly log: string[] = []
  sessions: ClosedSession[] = [
    sessionOn("s2", "2027-02-08", "s2.webp"),
    sessionOn("s1", "2027-02-01"),
  ]
  teams = [teamOf("s1", "blue"), teamOf("s2", "red"), teamOf("s2", "green")]
  played: ChampionPlayer[] = [
    { teamId: "blue", playerId: "ana" },
    { teamId: "blue", playerId: "zeca" },
    { teamId: "red", playerId: "bia" },
    { teamId: "green", playerId: "ana" },
  ]

  async inSnapshot<Result>(work: () => Promise<Result>) {
    this.log.push("snapshot")
    return work()
  }
  async listSeasons() {
    return [seasonOf("2027", "open"), seasonOf("2026", "closed")]
  }
  async findSeason({ groupId, seasonId }: SeasonRef) {
    if (groupId !== "racha") return null
    const seasons = await this.listSeasons()
    return seasons.find(({ id }) => id === seasonId) ?? null
  }
  async listPlayers() {
    this.log.push("players")
    return PLAYERS
  }
  async listSnapshots({ seasonId }: SeasonRef) {
    this.log.push(`snapshots of ${seasonId}`)
    return [
      ...[snapshotOf("ana", true), snapshotOf("bia", false)],
      snapshotOf("zeca", true),
    ]
  }
  async listClosedSessions({ seasonId }: SeasonRef) {
    this.log.push(`sessions of ${seasonId}`)
    return this.sessions
  }
  async listChampionTeams() {
    this.log.push("teams")
    return this.teams
  }
  async listChampionPlayers() {
    this.log.push("champions")
    return this.played
  }

  read(seasonId?: string, groupId = "racha") {
    return new GetHallOfFame(this, this, this, this, this).execute({
      ...{ groupId, seasonId },
    })
  }
}

const idsOf = (players: readonly SeasonPlayer[] | null) =>
  players?.map(({ id }) => id) ?? null

describe("GetHallOfFame (UC-24)", () => {
  it("has the champions of each session, with the co-champions and who played for them by name (RN-103)", async () => {
    const { sessions } = await new InMemoryHall().read()

    expect(
      sessions.map(({ id, champions }) => [
        id,
        ...champions.map(({ team, players }) => [team.id, ...idsOf(players)!]),
      ])
    ).toEqual([
      ["s2", ["red", "bia"], ["green", "ana"]],
      ["s1", ["blue", "zeca", "ana"]],
    ])
  })

  it("has the photo of each session that has one (RN-242)", async () => {
    const { sessions } = await new InMemoryHall().read()

    expect(sessions.map(({ championPhotoKey }) => championPhotoKey)).toEqual([
      ...["s2.webp", null],
    ])
  })

  it("reads the open season by default, which has no champions yet", async () => {
    const hall = new InMemoryHall()

    const { season, seasonChampions } = await hall.read()

    expect(season.id).toBe("2027")
    expect(seasonChampions).toBeNull()
    expect(hall.log).toContain("sessions of 2027")
    expect(hall.log).not.toContain("snapshots of 2027")
  })

  it("has the saved champions of a closed season, by name (RN-228)", async () => {
    const { season, seasonChampions } = await new InMemoryHall().read("2026")

    expect(season.id).toBe("2026")
    expect(idsOf(seasonChampions)).toEqual(["zeca", "ana"])
  })

  it("is empty in a season without closed sessions", async () => {
    const hall = new InMemoryHall()
    hall.sessions = []
    hall.teams = []
    hall.played = []

    expect((await hall.read()).sessions).toEqual([])
  })

  it("reads each thing once in a single snapshot, whatever the number of sessions", async () => {
    const hall = new InMemoryHall()

    await hall.read("2026")

    expect(hall.log).toEqual([
      ...["snapshot", "players", "snapshots of 2026"],
      ...["sessions of 2026", "teams", "champions"],
    ])
  })

  it("answers 404 to a season of another group or that does not exist (RN-002)", async () => {
    const hall = new InMemoryHall()

    await expect(hall.read("2026", "other")).rejects.toThrow(NotFoundError)
    await expect(hall.read("2020")).rejects.toThrow(NotFoundError)
  })
})
