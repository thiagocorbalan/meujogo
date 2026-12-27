import {
  RequestMethod,
  SetMetadata,
  createParamDecorator,
  type ExecutionContext,
} from "@nestjs/common"
import { METHOD_METADATA } from "@nestjs/common/constants.js"
import type { AdminAuditAuthor, AdminAuditData } from "../kernel/admin-audit.js"
import type { AdminRequest } from "./admin.guard.js"

const AUDITED_ACTION = Symbol("AuditedAction")

export interface AuditedActionDeclaration {
  readonly action: string
  /**
   * `param` is the name of the route param that holds the id, and
   * `responseField` the field of the response, for what the action creates.
   */
  readonly target:
    | { readonly type: string; readonly id: string }
    | { readonly type: string; readonly param: string }
    | { readonly type: string; readonly responseField: string }
  /** Taken from the `reason` of the body, and refused when nothing shows in it. */
  readonly reason?: "required"
}

/** Declares the line that `AdminAuditInterceptor` writes along with the action. */
export function AuditedAction(declaration: AuditedActionDeclaration) {
  return SetMetadata(AUDITED_ACTION, declaration)
}

export function auditedActionOf(
  handler: object
): AuditedActionDeclaration | undefined {
  return Reflect.getMetadata(AUDITED_ACTION, handler) as
    AuditedActionDeclaration | undefined
}

export function changesState(handler: object): boolean {
  return Reflect.getMetadata(METHOD_METADATA, handler) !== RequestMethod.GET
}

/** What the handler adds to the `data` of the line. */
export class AuditNotes {
  private notes: AdminAuditData = {}

  add(notes: AdminAuditData): void {
    this.notes = { ...this.notes, ...notes }
  }

  get data(): AdminAuditData {
    return this.notes
  }
}

export interface AuditedRequest extends AdminRequest {
  auditAuthor: AdminAuditAuthor
  auditNotes: AuditNotes
}

/** Who opens personal data, for the explicit `AdminAudit.record` of a read. */
export const CurrentAuditAuthor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AdminAuditAuthor =>
    context.switchToHttp().getRequest<AuditedRequest>().auditAuthor
)

export const CurrentAuditNotes = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuditNotes =>
    context.switchToHttp().getRequest<AuditedRequest>().auditNotes
)
