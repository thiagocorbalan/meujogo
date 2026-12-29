import {
  Inject,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import {
  adminAuditTargetIdSchema,
  adminReasonRequestSchema,
} from "@meujogo/shared"
import { from, lastValueFrom, type Observable } from "rxjs"
import type { Env } from "../config/env.js"
import {
  ADMIN_AUDIT,
  type AdminAudit,
  type AdminAuditRecord,
  type AdminAuditTarget,
} from "../kernel/admin-audit.js"
import { NotFoundError } from "../kernel/domain-error.js"
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from "../kernel/transaction-runner.js"
import { superadminAccessOf } from "./admin.guard.js"
import {
  AuditNotes,
  auditedActionOf,
  changesState,
  type AuditedActionDeclaration,
  type AuditedRequest,
} from "./audited-action.decorator.js"
import { clientIpOf } from "./client-ip.js"
import { ZodValidationPipe } from "./zod-validation.pipe.js"

interface HttpRequest extends AuditedRequest {
  readonly params: Readonly<Record<string, unknown>>
  readonly body?: unknown
}

const reasonPipe = new ZodValidationPipe(adminReasonRequestSchema)

/** Runs the declared action and writes its line in a single transaction. */
@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  constructor(
    @Inject(ADMIN_AUDIT) private readonly audit: AdminAudit,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(ConfigService) private readonly config: ConfigService<Env, true>
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const handler = context.getHandler()
    const request = context.switchToHttp().getRequest<HttpRequest>()
    this.identifyAuthor(context, request)
    const declaration = auditedActionOf(handler)
    if (declaration) {
      return from(this.runAudited(declaration, request, next))
    }
    if (changesState(handler)) {
      throw new Error("Admin route changes state without @AuditedAction")
    }
    return next.handle()
  }

  private identifyAuthor(context: ExecutionContext, request: HttpRequest) {
    request.auditAuthor = {
      userId: superadminAccessOf(context).user.id,
      ip: clientIpOf(
        request,
        this.config.get("AUTH_IP_ADDRESS_HEADERS", { infer: true })
      ),
    }
    request.auditNotes = new AuditNotes()
  }

  private async runAudited(
    declaration: AuditedActionDeclaration,
    request: HttpRequest,
    next: CallHandler
  ): Promise<unknown> {
    const targetOf = targetReader(declaration, request)
    const entry: Omit<AdminAuditRecord, "target"> = {
      author: request.auditAuthor,
      action: declaration.action,
      ...(declaration.reason && { reason: reasonOf(request) }),
    }
    return this.transactions.run(async () => {
      const response: unknown = await lastValueFrom(next.handle(), {
        defaultValue: undefined,
      })
      await this.audit.record({
        ...entry,
        target: targetOf(response),
        data: request.auditNotes.data,
      })
      return response
    })
  }
}

/** Refuses a param that is no id right away, before the action runs. */
function targetReader(
  { target }: AuditedActionDeclaration,
  { params }: HttpRequest
): (response: unknown) => AdminAuditTarget {
  if ("id" in target) return () => target
  const { type } = target
  if ("responseField" in target) {
    return (response) => ({
      type,
      id: createdId(fieldOf(response, target.responseField)),
    })
  }
  const id = adminAuditTargetIdSchema.safeParse(params[target.param])
  if (!id.success) throw new NotFoundError()
  return () => ({ type, id: id.data })
}

function createdId(value: unknown): string {
  const id = adminAuditTargetIdSchema.safeParse(value)
  if (!id.success) throw new Error("Audited response without its target")
  return id.data
}

function fieldOf(source: unknown, name: string): unknown {
  return typeof source === "object" && source !== null
    ? (Reflect.get(source, name) as unknown)
    : undefined
}

function reasonOf({ body }: HttpRequest): string {
  return reasonPipe.transform({ reason: fieldOf(body, "reason") }).reason
}
