export const CHAMPION_PHOTO_URLS = Symbol("ChampionPhotoUrls")

export interface ChampionPhoto {
  /** The current one of the group. */
  readonly slug: string
  readonly sessionId: string
  readonly key: string
}

export interface ChampionPhotoUrls {
  /** Only opens with the login of a member. It changes with the photo and never shows the key. */
  urlOf(photo: ChampionPhoto): string
}
