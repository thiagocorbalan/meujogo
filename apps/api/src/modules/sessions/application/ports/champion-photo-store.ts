import type { SessionRef } from "../session-ref.js"

export const CHAMPION_PHOTO_READER = Symbol("ChampionPhotoReader")

export interface ChampionPhotoReader {
  /** `null` without a photo, and also when the group has no such session. */
  findPhotoKey(ref: SessionRef): Promise<string | null>
}

export const CHAMPION_PHOTO_WRITER = Symbol("ChampionPhotoWriter")

export interface ChampionPhotoWriter {
  /** Needs the lock of the session, which has to be closed. */
  savePhotoKey(ref: SessionRef, key: string | null): Promise<void>
}
