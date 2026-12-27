import { z } from "zod"

export const adminPingSchema = z.object({ ok: z.literal(true) })

export type AdminPing = z.infer<typeof adminPingSchema>
