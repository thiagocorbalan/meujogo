import { z } from "zod"

export const apiErrorSchema = z.object({
  code: z.string().regex(/^[a-z]+(_[a-z]+)*$/),
  message: z.string().min(1),
})

export type ApiError = z.infer<typeof apiErrorSchema>
