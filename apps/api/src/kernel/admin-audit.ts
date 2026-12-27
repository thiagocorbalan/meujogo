export const ADMIN_AUDIT = Symbol("AdminAudit")

export interface AdminAuditAuthor {
  readonly userId: string
  readonly ip: string
}

export interface AdminAuditTarget {
  readonly type: string
  readonly id: string
}

type AdminAuditValue = string | number | boolean | null

/** Ids and values picked by the route: never the request, a secret or an email. */
export type AdminAuditData = Readonly<
  Record<string, AdminAuditValue | readonly AdminAuditValue[]>
>

export interface AdminAuditRecord {
  readonly author: AdminAuditAuthor
  readonly action: string
  readonly target: AdminAuditTarget
  readonly reason?: string
  readonly data?: AdminAuditData
}

export interface AdminAudit {
  /** Rejects when the line was not written: then nothing may be answered. */
  record(entry: AdminAuditRecord): Promise<void>
}
