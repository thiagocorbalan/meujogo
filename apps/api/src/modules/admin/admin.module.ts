import { Global, Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { ADMIN_AUDIT } from "../../kernel/admin-audit.js"
import { ListAdminAudit } from "./application/list-admin-audit.js"
import {
  ADMIN_AUDIT_READER,
  type AdminAuditReader,
} from "./application/ports/admin-audit-reader.js"
import { DrizzleAdminAuditLog } from "./infrastructure/drizzle-admin-audit-log.js"
import { AuditController } from "./presentation/audit.controller.js"
import { PingController } from "./presentation/ping.controller.js"

const providers: Provider[] = [
  {
    provide: DrizzleAdminAuditLog,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleAdminAuditLog(db),
  },
  { provide: ADMIN_AUDIT, useExisting: DrizzleAdminAuditLog },
  { provide: ADMIN_AUDIT_READER, useExisting: DrizzleAdminAuditLog },
  {
    provide: ListAdminAudit,
    inject: [ADMIN_AUDIT_READER],
    useFactory: (log: AdminAuditReader) => new ListAdminAudit(log),
  },
]

@Global()
@Module({
  controllers: [AuditController, PingController],
  providers,
  exports: [ADMIN_AUDIT],
})
export class AdminModule {}
