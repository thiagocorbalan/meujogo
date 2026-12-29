import type {
  AdminAuditFilter,
  AdminAuditLine,
  AdminAuditReader,
} from "./ports/admin-audit-reader.js"

const PAGE_SIZE = 50

export class ListAdminAudit {
  constructor(private readonly log: AdminAuditReader) {}

  async execute({
    page,
    ...filter
  }: AdminAuditFilter & { page: number }): Promise<{
    lines: AdminAuditLine[]
    hasMore: boolean
  }> {
    // One line beyond the page tells whether there is another one.
    const found = await this.log.list({
      ...filter,
      offset: (page - 1) * PAGE_SIZE,
      limit: PAGE_SIZE + 1,
    })
    return {
      lines: found.slice(0, PAGE_SIZE),
      hasMore: found.length > PAGE_SIZE,
    }
  }
}
