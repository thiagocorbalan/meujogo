import { and, desc, eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { adminAuditLog } from "../../../db/schema/index.js"
import type {
  AdminAudit,
  AdminAuditRecord,
} from "../../../kernel/admin-audit.js"
import type {
  AdminAuditLine,
  AdminAuditReader,
  AdminAuditSlice,
} from "../application/ports/admin-audit-reader.js"

export class DrizzleAdminAuditLog implements AdminAudit, AdminAuditReader {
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

  list({
    targetType,
    targetId,
    offset,
    limit,
  }: AdminAuditSlice): Promise<AdminAuditLine[]> {
    return this.db
      .select()
      .from(adminAuditLog)
      .where(
        and(
          targetType === undefined
            ? undefined
            : eq(adminAuditLog.targetType, targetType),
          targetId === undefined
            ? undefined
            : eq(adminAuditLog.targetId, targetId)
        )
      )
      .orderBy(desc(adminAuditLog.createdAt), desc(adminAuditLog.id))
      .limit(limit)
      .offset(offset)
  }
}
