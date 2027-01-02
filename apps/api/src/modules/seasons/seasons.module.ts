import { Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { ListSeasons } from "./application/list-seasons.js"
import {
  SEASON_READER,
  type SeasonReader,
} from "./application/ports/season-reader.js"
import { DrizzleSeasonReader } from "./infrastructure/drizzle-season-reader.js"
import { SeasonsController } from "./presentation/seasons.controller.js"

const providers: Provider[] = [
  {
    provide: SEASON_READER,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSeasonReader(db),
  },
  {
    provide: ListSeasons,
    inject: [SEASON_READER],
    useFactory: (seasons: SeasonReader) => new ListSeasons(seasons),
  },
]

@Module({ controllers: [SeasonsController], providers })
export class SeasonsModule {}
