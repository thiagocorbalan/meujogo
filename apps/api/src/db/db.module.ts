import {
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
} from "@nestjs/common"
import type { Pool } from "pg"
import { DatabaseHealthIndicator } from "./database-health.indicator.js"
import { DATABASE, DATABASE_POOL } from "./database.js"
import { databaseProviders } from "./database.providers.js"

@Global()
@Module({
  providers: [...databaseProviders, DatabaseHealthIndicator],
  exports: [DATABASE, DatabaseHealthIndicator],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end()
  }
}
