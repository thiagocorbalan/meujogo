import { Inject, Injectable } from "@nestjs/common"
import {
  closingPreviewSchema,
  dayRankingSchema,
  sessionSchema,
  type ClosingPreview,
  type DayRanking,
  type Session as SessionResponse,
} from "@meujogo/shared"
import {
  CHAMPION_PHOTO_URLS,
  type ChampionPhoto,
  type ChampionPhotoUrls,
} from "../../../kernel/champion-photo-urls.js"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import {
  DescribeSession,
  type SessionDescription,
} from "../application/describe-session.js"
import type { DayRankingView } from "../application/get-day-ranking.js"
import type { RosterPlayer } from "../application/ports/attendance-roster.js"
import type { ClosingPreviewView } from "../application/preview-closing.js"
import type { SessionRef } from "../application/session-ref.js"
import type { Session } from "../domain/session.js"
import { toClosingPreview, toResultResponse } from "./closing-response.js"
import { toDayRanking } from "./day-ranking-response.js"
import { toSessionMatch } from "./match-response.js"
import { toPlayerResponse } from "./player-response.js"
import { toSetupResponse } from "./setup-response.js"

interface RankingReader extends Omit<ChampionPhoto, "key"> {
  readonly userId: string
}

@Injectable()
export class SessionPresenter {
  constructor(
    private readonly describeSession: DescribeSession,
    @Inject(IMAGE_STORE) private readonly images: ImageStore,
    @Inject(CHAMPION_PHOTO_URLS) private readonly photoUrls: ChampionPhotoUrls
  ) {}

  /** The session with what is saved of it now, for the account of who reads. */
  async show(
    session: Session,
    { groupId, userId }: Pick<SessionRef, "groupId"> & { userId: string }
  ): Promise<SessionResponse> {
    return this.present(
      await this.describeSession.execute(groupId, session),
      userId
    )
  }

  present(
    {
      session,
      teams,
      queue,
      setup,
      matches,
      changeover,
      result,
    }: SessionDescription,
    userId: string
  ): SessionResponse {
    const toResponse = this.playerResponseFor(userId)
    return sessionSchema.parse({
      ...session,
      startsAt: session.startsAt.toISOString(),
      teams: teams.map((team) => ({
        ...team,
        players: team.players.map(toResponse),
      })),
      queue: queue.map(toResponse),
      setup: setup && toSetupResponse(setup, toResponse),
      matches: matches.map(toSessionMatch),
      changeover: changeover && {
        lastFinishedAt: changeover.lastFinishedAt.toISOString(),
        serverNow: changeover.serverNow.toISOString(),
      },
      result: result && toResultResponse(result, toResponse),
    })
  }

  presentClosing(preview: ClosingPreviewView, userId: string): ClosingPreview {
    return closingPreviewSchema.parse(
      toClosingPreview(preview, this.playerResponseFor(userId))
    )
  }

  presentRanking(
    { championPhotoKey: key, ...ranking }: DayRankingView,
    { userId, ...address }: RankingReader
  ): DayRanking {
    return dayRankingSchema.parse({
      ...toDayRanking(ranking, this.playerResponseFor(userId)),
      championPhotoUrl: key && this.photoUrls.urlOf({ ...address, key }),
    })
  }

  private playerResponseFor(userId: string) {
    return (player: RosterPlayer) =>
      toPlayerResponse(player, { userId, images: this.images })
  }
}
