import { z } from "zod"

export const meSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).nullable(),
  email: z.email(),
  image: z.url().nullable(),
  platformRole: z.enum(["user", "superadmin"]),
  twoFactorEnabled: z.boolean(),
})

export type Me = z.infer<typeof meSchema>
