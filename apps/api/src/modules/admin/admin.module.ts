import { Global, Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { ADMIN_AUDIT } from "../../kernel/admin-audit.js"
import { DrizzleAdminAuditLog } from "./infrastructure/drizzle-admin-audit-log.js"
import { PingController } from "./presentation/ping.controller.js"

const providers: Provider[] = [
  {
    provide: ADMIN_AUDIT,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleAdminAuditLog(db),
  },
]

@Global()
@Module({
  controllers: [PingController],
  providers,
  exports: [ADMIN_AUDIT],
})
export class AdminModule {}
