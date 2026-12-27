import { drizzle } from "drizzle-orm/node-postgres"
import { envShape } from "./config/env.js"
import { DATABASE_CASING } from "./db/database.js"
import { createPool } from "./db/database.providers.js"
import * as schema from "./db/schema/index.js"
import { PromoteSuperadmin } from "./modules/auth/application/promote-superadmin.js"
import { DrizzlePlatformAccountsLock } from "./modules/auth/infrastructure/drizzle-platform-accounts.js"
import { promoteSuperadminCommand } from "./modules/auth/presentation/promote-superadmin.command.js"

const env = envShape.pick({ DATABASE_URL: true }).safeParse(process.env)

if (env.success) {
  const pool = createPool(env.data.DATABASE_URL)
  const db = drizzle({ client: pool, schema, casing: DATABASE_CASING })
  const { exitCode, message } = await promoteSuperadminCommand(
    process.argv.slice(2),
    new PromoteSuperadmin(new DrizzlePlatformAccountsLock(db))
  )
  await pool.end()
  console.log(message)
  process.exitCode = exitCode
} else {
  console.log("Falta a DATABASE_URL, ou ela não é um endereço do Postgres.")
  process.exitCode = 1
}
