import { NotFoundError } from "../../../kernel/domain-error.js"
import type { ReadSnapshot } from "../../../kernel/read-snapshot.js"
import type { SeasonPlayer } from "../domain/season-player.js"
import type { Season, SeasonRef } from "../domain/season.js"
import type {
  ChampionTeam,
  ClosedSession,
  HallOfFameReader,
} from "./ports/hall-of-fame-reader.js"
import type { SeasonHistory } from "./ports/season-history.js"
import type { SeasonReader } from "./ports/season-reader.js"
import type { SeasonSnapshotStore } from "./ports/season-snapshot-store.js"

export interface HallOfFameSession extends ClosedSession {
  readonly champions: readonly {
    readonly team: ChampionTeam
    /** By name. */
    readonly players: readonly SeasonPlayer[]
  }[]
}

export interface HallOfFameView {
  readonly season: Season
  /** By name. `null` while the season is open. */
  readonly seasonChampions: readonly SeasonPlayer[] | null
  /** From the newest to the oldest. */
  readonly sessions: readonly HallOfFameSession[]
}

interface HallOfFameRequest extends Pick<SeasonRef, "groupId"> {
  /** Without it, the open one. */
  readonly seasonId?: string | undefined
}

export class GetHallOfFame {
  constructor(
    private readonly snapshot: ReadSnapshot,
    private readonly seasons: Pick<SeasonReader, "findSeason" | "listSeasons">,
    private readonly hall: HallOfFameReader,
    private readonly history: Pick<SeasonHistory, "listPlayers">,
    private readonly snapshots: Pick<SeasonSnapshotStore, "listSnapshots">
  ) {}

  execute(request: HallOfFameRequest): Promise<HallOfFameView> {
    return this.snapshot.inSnapshot(async () => {
      const season = await this.findSeason(request)
      if (!season) throw new NotFoundError()
      const ref = { groupId: request.groupId, seasonId: season.id }
      const players = await this.history.listPlayers(ref.groupId)
      return {
        season,
        seasonChampions:
          season.status === "closed"
            ? await this.seasonChampionsOf(ref, players)
            : null,
        sessions: await this.sessionsOf(ref, players),
      }
    })
  }

  private async findSeason({
    groupId,
    seasonId,
  }: HallOfFameRequest): Promise<Season | null> {
    if (seasonId) return this.seasons.findSeason({ groupId, seasonId })
    const seasons = await this.seasons.listSeasons(groupId)
    return seasons.find(({ status }) => status === "open") ?? null
  }

  private async seasonChampionsOf(
    ref: SeasonRef,
    players: readonly SeasonPlayer[]
  ): Promise<SeasonPlayer[]> {
    const saved = await this.snapshots.listSnapshots(ref)
    const champions = saved.filter(({ isChampion }) => isChampion)
    const ids = new Set(champions.map(({ playerId }) => playerId))
    return players.filter(({ id }) => ids.has(id))
  }

  private async sessionsOf(
    ref: SeasonRef,
    players: readonly SeasonPlayer[]
  ): Promise<HallOfFameSession[]> {
    const sessions = await this.hall.listClosedSessions(ref)
    const teams = await this.hall.listChampionTeams(ref)
    const played = await this.hall.listChampionPlayers(ref)
    const playersOf = (teamId: string) => {
      const own = played.filter((champion) => champion.teamId === teamId)
      const ids = new Set(own.map(({ playerId }) => playerId))
      return players.filter(({ id }) => ids.has(id))
    }
    return sessions.map((session) => ({
      ...session,
      champions: teams
        .filter(({ sessionId }) => sessionId === session.id)
        .map((team) => ({ team, players: playersOf(team.id) })),
    }))
  }
}
