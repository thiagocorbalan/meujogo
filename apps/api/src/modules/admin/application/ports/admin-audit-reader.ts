import type { AdminAuditData } from "../../../../kernel/admin-audit.js"

export const ADMIN_AUDIT_READER = Symbol("AdminAuditReader")

export interface AdminAuditLine {
  readonly id: string
  readonly actorId: string
  readonly action: string
  readonly targetType: string
  readonly targetId: string
  readonly reason: string | null
  readonly data: AdminAuditData
  readonly ip: string
  readonly createdAt: Date
}

export interface AdminAuditFilter {
  readonly targetType?: string
  readonly targetId?: string
}

export interface AdminAuditSlice extends AdminAuditFilter {
  readonly offset: number
  readonly limit: number
}

export interface AdminAuditReader {
  /** From the newest to the oldest, in an order that never changes between pages. */
  list(slice: AdminAuditSlice): Promise<AdminAuditLine[]>
}
