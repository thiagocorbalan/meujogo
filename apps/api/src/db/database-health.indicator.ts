import { Inject, Injectable } from "@nestjs/common"
import { sql } from "drizzle-orm"
import { DATABASE, type Database } from "./database.js"

export const PING_TIMEOUT_MS = 1000

@Injectable()
export class DatabaseHealthIndicator {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async ping(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), PING_TIMEOUT_MS)
    })
    const query = this.db.execute(sql`select 1`).then(
      () => true,
      () => false
    )

    try {
      return await Promise.race([query, timeout])
    } finally {
      clearTimeout(timer)
    }
  }
}
