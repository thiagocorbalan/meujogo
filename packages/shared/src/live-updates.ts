import { z } from "zod"

export const liveSubjectSchema = z.enum([
  "session",
  "attendance",
  "teams",
  "match",
])

/** The data of the `update` event: what to read again, and never the data itself. */
export const liveUpdateSchema = z.object({
  changes: z.array(liveSubjectSchema).min(1),
  /** Only when a single match changed. */
  matchId: z.uuid().optional(),
})

export type LiveSubject = z.infer<typeof liveSubjectSchema>
export type LiveUpdate = z.infer<typeof liveUpdateSchema>
