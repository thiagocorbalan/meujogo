import { z } from "zod"

export const meSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.email(),
  image: z.url().nullable(),
})

export type Me = z.infer<typeof meSchema>
