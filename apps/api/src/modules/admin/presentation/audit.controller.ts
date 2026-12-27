import { Get, Inject, Query } from "@nestjs/common"
import {
  adminAuditPageSchema,
  listAdminAuditQuerySchema,
  type AdminAuditPage,
  type ListAdminAuditQuery,
} from "@meujogo/shared"
import { AdminController } from "../../../http/admin-controller.decorator.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import { ListAdminAudit } from "../application/list-admin-audit.js"

@AdminController("audit")
export class AuditController {
  constructor(
    @Inject(ListAdminAudit) private readonly listAdminAudit: ListAdminAudit
  ) {}

  @Get()
  async list(
    @Query(new ZodValidationPipe(listAdminAuditQuerySchema))
    query: ListAdminAuditQuery
  ): Promise<AdminAuditPage> {
    const { lines, hasMore } = await this.listAdminAudit.execute(query)
    return adminAuditPageSchema.parse({
      entries: lines.map((line) => ({
        ...line,
        createdAt: line.createdAt.toISOString(),
      })),
      page: query.page,
      hasMore,
    })
  }
}
