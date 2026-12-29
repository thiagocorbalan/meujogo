import { z } from "zod"
import { limitedRequiredText } from "./visible-text.ts"

export const MAX_ADMIN_REASON = 500
const MAX_AUDIT_TARGET_TYPE = 60
const MAX_AUDIT_TARGET_ID = 200
const MAX_AUDIT_PAGE = 10_000

const REASON_REQUIRED = "Escreva o motivo."
const REASON_TOO_LONG = `O motivo tem no máximo ${String(MAX_ADMIN_REASON)} caracteres.`
const TARGET_ID_INVALID = "Alvo inválido."
const TARGET_TYPE_INVALID = "Tipo de alvo inválido."
const TARGET_TYPE_REQUIRED = "Informe o tipo do alvo."
const PAGE_INVALID = "Página inválida."

const WITHOUT_CONTROL_CHARACTERS = /^\P{Cc}+$/u
const PAGE_NUMBER = /^[1-9]\d*$/

export const adminPingSchema = z.object({ ok: z.literal(true) })

export const adminReasonRequestSchema = z.object({
  reason: limitedRequiredText(MAX_ADMIN_REASON, {
    invalid: REASON_REQUIRED,
    tooLong: REASON_TOO_LONG,
  }),
})

export const adminAuditTargetIdSchema = z
  .string(TARGET_ID_INVALID)
  .max(MAX_AUDIT_TARGET_ID, TARGET_ID_INVALID)
  .regex(WITHOUT_CONTROL_CHARACTERS, TARGET_ID_INVALID)
  // One spelling per uuid, so that the filter finds what the log wrote.
  .overwrite((id) => (z.uuid().safeParse(id).success ? id.toLowerCase() : id))

export const listAdminAuditQuerySchema = z
  .object({
    targetType: z
      .string(TARGET_TYPE_INVALID)
      .regex(WITHOUT_CONTROL_CHARACTERS, {
        error: TARGET_TYPE_INVALID,
        abort: true,
      })
      .max(MAX_AUDIT_TARGET_TYPE, TARGET_TYPE_INVALID)
      .optional(),
    targetId: adminAuditTargetIdSchema.optional(),
    page: z
      .string(PAGE_INVALID)
      .regex(PAGE_NUMBER, PAGE_INVALID)
      .transform(Number)
      .pipe(z.number(PAGE_INVALID).max(MAX_AUDIT_PAGE, PAGE_INVALID))
      .default(1),
  })
  .refine(
    ({ targetType, targetId }) =>
      targetId === undefined || targetType !== undefined,
    { path: ["targetType"], error: TARGET_TYPE_REQUIRED }
  )

const auditValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
])

export const adminAuditEntrySchema = z.object({
  id: z.uuid(),
  actorId: z.string().min(1),
  action: z.string().min(1),
  targetType: z.string().min(1),
  targetId: z.string().min(1),
  reason: z.string().min(1).nullable(),
  data: z.record(
    z.string(),
    z.union([auditValueSchema, z.array(auditValueSchema)])
  ),
  ip: z.string().min(1),
  createdAt: z.iso.datetime(),
})

export const adminAuditPageSchema = z.object({
  entries: z.array(adminAuditEntrySchema),
  page: z.int().min(1),
  hasMore: z.boolean(),
})

export type ListAdminAuditQuery = z.infer<typeof listAdminAuditQuerySchema>
export type AdminAuditEntry = z.infer<typeof adminAuditEntrySchema>
export type AdminAuditPage = z.infer<typeof adminAuditPageSchema>
export type AdminPing = z.infer<typeof adminPingSchema>
export type AdminReasonRequest = z.infer<typeof adminReasonRequestSchema>
