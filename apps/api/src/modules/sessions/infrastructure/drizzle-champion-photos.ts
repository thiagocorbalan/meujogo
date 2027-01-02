import { eq, isNotNull } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { gameSession } from "../../../db/schema/index.js"
import type {
  ChampionPhotoKeys,
  ChampionPhotoReader,
  ChampionPhotoWriter,
} from "../application/ports/champion-photo-store.js"
import type { SessionRef } from "../application/session-ref.js"
import { isSession } from "./session-rows.js"

export class DrizzleChampionPhotos
  implements ChampionPhotoReader, ChampionPhotoWriter, ChampionPhotoKeys
{
  constructor(private readonly db: Database) {}

  async findPhotoKey(ref: SessionRef): Promise<string | null> {
    const [session] = await this.db
      .select({ key: gameSession.championPhotoKey })
      .from(gameSession)
      .where(isSession(ref))
    return session?.key ?? null
  }

  async savePhotoKey(ref: SessionRef, key: string | null): Promise<void> {
    await this.db
      .update(gameSession)
      .set({ championPhotoKey: key })
      .where(isSession(ref))
  }

  async listKeysInUse(): Promise<string[]> {
    const sessions = await this.db
      .select({ key: gameSession.championPhotoKey })
      .from(gameSession)
      .where(isNotNull(gameSession.championPhotoKey))
    return sessions.flatMap(({ key }) => key ?? [])
  }

  async findKeyOf(sessionId: string): Promise<string | null | undefined> {
    const [session] = await this.db
      .select({ key: gameSession.championPhotoKey })
      .from(gameSession)
      .where(eq(gameSession.id, sessionId))
    return session?.key
  }
}
