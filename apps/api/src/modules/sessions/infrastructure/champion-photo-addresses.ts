import type {
  ChampionPhoto,
  ChampionPhotoUrls,
} from "../../../kernel/champion-photo-urls.js"

const VERSION_LENGTH = 16

export class ChampionPhotoAddresses implements ChampionPhotoUrls {
  constructor(
    private readonly apiUrl: string,
    /** One way: the address goes to access logs, and the key cannot. */
    private readonly digest: (text: string) => string
  ) {}

  urlOf({ slug, sessionId, key }: ChampionPhoto): string {
    const url = new URL(
      `/groups/${slug}/sessions/${sessionId}/champion-photo`,
      this.apiUrl
    )
    url.searchParams.set("v", this.digest(key).slice(0, VERSION_LENGTH))
    return url.href
  }
}
