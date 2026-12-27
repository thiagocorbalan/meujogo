import { z } from "zod"
import { limitedRequiredText } from "./visible-text.ts"

export const MAX_ADMIN_REASON = 500
const MAX_AUDIT_TARGET_ID = 200

const REASON_REQUIRED = "Escreva o motivo."
const REASON_TOO_LONG = `O motivo tem no máximo ${String(MAX_ADMIN_REASON)} caracteres.`
const TARGET_ID_INVALID = "Alvo inválido."

const WITHOUT_CONTROL_CHARACTERS = /^\P{Cc}+$/u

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

export type AdminPing = z.infer<typeof adminPingSchema>
export type AdminReasonRequest = z.infer<typeof adminReasonRequestSchema>
