import { z } from "zod"

const optionalText = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(1).optional()
)

const httpUrl = z.url({ protocol: /^https?$/ })

const PRODUCTION_REQUIRED = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "RESEND_API_KEY",
  "EMAIL_FROM",
] as const

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: httpUrl,
    WEB_ORIGIN: httpUrl,
    AUTH_COOKIE_DOMAIN: optionalText,
    GOOGLE_CLIENT_ID: optionalText,
    GOOGLE_CLIENT_SECRET: optionalText,
    RESEND_API_KEY: optionalText,
    EMAIL_FROM: optionalText,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return
    for (const name of PRODUCTION_REQUIRED) {
      if (!env[name]) {
        ctx.addIssue({ code: "custom", path: [name], message: "required" })
      }
    }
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
