import { z } from "zod"

export const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
})

export type Env = z.infer<typeof envSchema>

export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config)
  if (!result.success) {
    // Only variable names go into the message: values may hold credentials.
    const names = [...new Set(result.error.issues.map((i) => i.path.join(".")))]
    throw new Error(`Invalid environment variables: ${names.join(", ")}`)
  }
  return result.data
}
