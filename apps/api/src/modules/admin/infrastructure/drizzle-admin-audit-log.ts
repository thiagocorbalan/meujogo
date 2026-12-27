import type { Database } from "../../../db/database.js"
import { adminAuditLog } from "../../../db/schema/index.js"
import type {
  AdminAudit,
  AdminAuditRecord,
} from "../../../kernel/admin-audit.js"

export class DrizzleAdminAuditLog implements AdminAudit {
  constructor(private readonly db: Database) {}

  async record({
    author,
    action,
    target,
    reason,
    data = {},
  }: AdminAuditRecord): Promise<void> {
    await this.db.insert(adminAuditLog).values({
      actorId: author.userId,
      action,
      targetType: target.type,
      targetId: target.id,
      reason,
      data,
      ip: author.ip,
    })
  }
}
