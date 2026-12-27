import { z } from "zod"

export const groupLimitSchema = z.object({
  canCreate: z.boolean(),
  onWaitlist: z.boolean(),
})

export type GroupLimit = z.infer<typeof groupLimitSchema>
