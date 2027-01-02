import type { Season } from "../domain/season.js"
import type { SeasonReader } from "./ports/season-reader.js"

export class ListSeasons {
  constructor(private readonly seasons: Pick<SeasonReader, "listSeasons">) {}

  execute(groupId: string): Promise<Season[]> {
    return this.seasons.listSeasons(groupId)
  }
}
