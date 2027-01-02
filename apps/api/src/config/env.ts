import path from "node:path"
import { z } from "zod"

function emptyAsUnset(value: unknown): unknown {
  return value === "" ? undefined : value
}

const optionalText = z.preprocess(emptyAsUnset, z.string().min(1).optional())

/** The folders of the env are relative to it. */
export const API_ROOT = path.resolve(import.meta.dirname, "../..")

const DEFAULT_UPLOADS_DIR = "uploads"

const headerList = z.preprocess(
  (value) => (typeof value === "string" ? splitHeaders(value) : value),
  z.array(z.string().min(1)).min(1).optional()
)

function splitHeaders(value: string): string[] | undefined {
  const headers = value
    .split(",")
    .map((header) => header.trim().toLowerCase())
    .filter(Boolean)
  return headers.length > 0 ? headers : undefined
}

const DEFAULT_IP_ADDRESS_HEADERS = ["x-forwarded-for"]

const MAX_ADMIN_ACCESS_WINDOW_SECONDS = 900

const adminAccessWindow = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_ADMIN_ACCESS_WINDOW_SECONDS)
    .default(MAX_ADMIN_ACCESS_WINDOW_SECONDS)
)

const optionalPort = z.preprocess(
  emptyAsUnset,
  z.coerce.number().int().min(1).max(65535).optional()
)

const httpUrl = z.url({ protocol: /^https?$/ })

const PRODUCTION_REQUIRED = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "AUTH_IP_ADDRESS_HEADERS",
  "UPLOADS_DIR",
  "PRIVATE_UPLOADS_DIR",
] as const

const DEVELOPMENT_ONLY = ["SMTP_HOST", "SMTP_PORT"] as const

const HTTPS_IN_PRODUCTION = ["BETTER_AUTH_URL", "WEB_ORIGIN"] as const

export const envShape = z.object({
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
  SMTP_HOST: optionalText,
  SMTP_PORT: optionalPort,
  AUTH_IP_ADDRESS_HEADERS: headerList,
  UPLOADS_DIR: optionalText,
  PRIVATE_UPLOADS_DIR: optionalText,
  ADMIN_ACCESS_WINDOW_SECONDS: adminAccessWindow,
})

type EnvInput = z.output<typeof envShape>

function requireSmtpPair(env: EnvInput, ctx: z.RefinementCtx): void {
  if (Boolean(env.SMTP_HOST) === Boolean(env.SMTP_PORT)) return
  const missing = env.SMTP_HOST ? "SMTP_PORT" : "SMTP_HOST"
  ctx.addIssue({ code: "custom", path: [missing], message: "required" })
}

function refuseDevelopmentOnly(env: EnvInput, ctx: z.RefinementCtx): void {
  for (const name of DEVELOPMENT_ONLY) {
    if (!env[name]) continue
    ctx.addIssue({ code: "custom", path: [name], message: "development only" })
  }
}

/** The public folder may be served by something else than the API, with all that is inside. */
function requireSeparateFolders(env: EnvInput, ctx: z.RefinementCtx): void {
  const { UPLOADS_DIR: open, PRIVATE_UPLOADS_DIR: closed } = env
  if (!open || !closed) return
  if (!isInside(open, closed) && !isInside(closed, open)) return
  ctx.addIssue({
    ...{ code: "custom", path: ["PRIVATE_UPLOADS_DIR"], message: "separate" },
  })
}

function isInside(parent: string, child: string): boolean {
  const [from, to] = [parent, child].map((dir) => path.resolve(API_ROOT, dir))
  const steps = path.relative(from ?? "", to ?? "").split(path.sep)
  return steps[0] !== ".."
}

export const envSchema = envShape
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return requireSmtpPair(env, ctx)
    refuseDevelopmentOnly(env, ctx)
    requireSeparateFolders(env, ctx)
    for (const name of HTTPS_IN_PRODUCTION) {
      if (!env[name].startsWith("https://")) {
        ctx.addIssue({ code: "custom", path: [name], message: "https" })
      }
    }
    for (const name of PRODUCTION_REQUIRED) {
      if (!env[name]?.length) {
        ctx.addIssue({ code: "custom", path: [name], message: "required" })
      }
    }
  })
  .transform((env) => ({
    ...env,
    AUTH_IP_ADDRESS_HEADERS:
      env.AUTH_IP_ADDRESS_HEADERS ?? DEFAULT_IP_ADDRESS_HEADERS,
    UPLOADS_DIR: env.UPLOADS_DIR ?? DEFAULT_UPLOADS_DIR,
  }))

export type Env = z.output<typeof envSchema>

export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config)
  if (!result.success) {
    // Only variable names go into the message: values may hold credentials.
    const names = [...new Set(result.error.issues.map((i) => i.path.join(".")))]
    throw new Error(`Invalid environment variables: ${names.join(", ")}`)
  }
  return result.data
}
