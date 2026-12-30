import { betterAuth, type BetterAuthOptions } from "better-auth"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { emailOTP } from "better-auth/plugins/email-otp"
import { HttpStatus, Logger } from "@nestjs/common"
import type { Env } from "../../../../config/env.js"
import { apiErrorForStatus } from "../../../../http-error.js"
import type { ConsumeSignInCodeQuota } from "../../application/consume-sign-in-code-quota.js"
import type { DeliverSignInCode } from "../../application/deliver-sign-in-code.js"
import { DomainError } from "../../../../kernel/domain-error.js"
import type { RateLimitRule } from "../../domain/rate-limit-rule.js"
import {
  SIGN_IN_CODE_ALLOWED_ATTEMPTS,
  SIGN_IN_CODE_LENGTH,
  SIGN_IN_CODE_TTL_MINUTES,
} from "../../domain/sign-in-code.js"
import {
  CLOSED_ADMIN_PATHS,
  CLOSED_TWO_FACTOR_PATHS,
  platformRolePlugin,
  totpPlugin,
} from "./platform-plugins.js"
import {
  VERIFY_TOTP_PATH,
  guardTotpRoute,
  recordTotpVerification,
  type TotpUseCases,
} from "./totp-hooks.js"
import { TOTP_ATTEMPT_RATE_LIMIT } from "../../domain/totp.js"
import { createRedactingLogger } from "./redacting-logger.js"

const APP_NAME = "Meu Jogo"

const SEND_SIGN_IN_CODE_PATH = "/email-otp/send-verification-otp"

const SIGN_IN_WITH_CODE_PATH = "/sign-in/email-otp"

const UNUSED_PLUGIN_PATHS = [
  "/email-otp/request-password-reset",
  "/forget-password/email-otp",
  "/email-otp/reset-password",
]

// Google hands out a new ID token on refresh, and signing in with it would pass for a recent login.
const PROVIDER_TOKEN_PATHS = ["/refresh-token", "/get-access-token"]

// It saves a name of any size; the account changes only through the API's own route.
const UPDATE_ACCOUNT_PATH = "/update-user"

// Signing in with Google already links by the e-mail, and this one keeps the address of who gives up halfway.
const LINK_PROVIDER_PATH = "/link-social"

const CLOSED_PATHS = [
  LINK_PROVIDER_PATH,
  UPDATE_ACCOUNT_PATH,
  ...UNUSED_PLUGIN_PATHS,
  ...PROVIDER_TOKEN_PATHS,
  ...CLOSED_ADMIN_PATHS,
  ...CLOSED_TWO_FACTOR_PATHS,
]

const READ_SESSION_PATH = "/get-session"

const CODE_ATTEMPTS_PER_IP: RateLimitRule = { window: 600, max: 10 }

// Better Auth prunes rate_limit rows idle longer than its longest window, the per-address rows included.
export const IP_RATE_LIMITS = {
  [SEND_SIGN_IN_CODE_PATH]: { window: 60, max: 3 },
  [SIGN_IN_WITH_CODE_PATH]: CODE_ATTEMPTS_PER_IP,
  "/email-otp/check-verification-otp": CODE_ATTEMPTS_PER_IP,
  [VERIFY_TOTP_PATH]: { window: TOTP_ATTEMPT_RATE_LIMIT.window, max: 100 },
} satisfies Record<string, RateLimitRule>

export interface TranslatedDomainError {
  status: number
  body: { code: string; message: string }
}

export type TranslateDomainError = (error: DomainError) => TranslatedDomainError

export interface AuthDependencies {
  database: BetterAuthOptions["database"]
  env: Env
  consumeSignInCodeQuota: Pick<ConsumeSignInCodeQuota, "execute">
  deliverSignInCode: Pick<DeliverSignInCode, "execute">
  totp: TotpUseCases
  translateDomainError: TranslateDomainError
}

export function createAuth({
  database,
  env,
  consumeSignInCodeQuota,
  deliverSignInCode,
  totp,
  translateDomainError,
}: AuthDependencies) {
  const rejectingDomainErrors = domainErrorRejecter(translateDomainError)
  return betterAuth({
    appName: APP_NAME,
    logger: createRedactingLogger(new Logger("BetterAuth")),
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.WEB_ORIGIN],
    database,
    emailAndPassword: { enabled: false },
    disabledPaths: CLOSED_PATHS,
    session: {
      additionalFields: {
        totpVerifiedAt: { type: "date", required: false, input: false },
      },
    },
    socialProviders: socialProviders(env),
    account: { encryptOAuthTokens: true },
    databaseHooks: {
      user: { create: { before: discardProfileSentWithCode } },
      account: {
        create: { before: discardIdToken },
        update: { before: discardIdToken },
      },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        ...IP_RATE_LIMITS,
        // A whole group on one Wi-Fi shares the address, and only who has the signed cookie reads anything.
        [READ_SESSION_PATH]: false,
      },
    },
    advanced: {
      ...cookieOptions(env),
      ipAddress: { ipAddressHeaders: env.AUTH_IP_ADDRESS_HEADERS },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // disabledPaths compares the request address; this one compares the resolved route.
        if (CLOSED_PATHS.includes(ctx.path)) throw notFound()
        await rejectingDomainErrors(() => guardTotpRoute(ctx, totp))
        // The plugin stores the new code before sending it, so the quota is checked before the endpoint runs.
        if (ctx.path !== SEND_SIGN_IN_CODE_PATH) return
        await rejectingDomainErrors(() =>
          consumeSignInCodeQuota.execute(String(ctx.body?.email ?? ""))
        )
      }),
      after: createAuthMiddleware((ctx) =>
        rejectingDomainErrors(() => recordTotpVerification(ctx, totp))
      ),
    },
    plugins: [
      platformRolePlugin(),
      totpPlugin(APP_NAME),
      emailOTP({
        otpLength: SIGN_IN_CODE_LENGTH,
        expiresIn: SIGN_IN_CODE_TTL_MINUTES * 60,
        allowedAttempts: SIGN_IN_CODE_ALLOWED_ATTEMPTS,
        disableSignUp: false,
        storeOTP: "hashed",
        sendVerificationOTP: ({ email, otp }) =>
          deliverSignInCode.execute({ email, code: otp }),
      }),
    ],
  })
}

export type Auth = ReturnType<typeof createAuth>

function notFound() {
  return new APIError("NOT_FOUND", apiErrorForStatus(HttpStatus.NOT_FOUND))
}

// encryptOAuthTokens leaves the ID token in plain text, and nothing reads it after sign-in.
async function discardIdToken() {
  return { data: { idToken: null } }
}

// The plugin copies the name and the image of the request into a new account, without validating them.
async function discardProfileSentWithCode(
  _account: unknown,
  context: { path?: string } | null
) {
  if (context?.path !== SIGN_IN_WITH_CODE_PATH) return
  return { data: { name: "", image: null } }
}

function socialProviders(env: Env): BetterAuthOptions["socialProviders"] {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return {}
  return {
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    },
  }
}

function cookieOptions(env: Env): BetterAuthOptions["advanced"] {
  return {
    useSecureCookies: env.NODE_ENV !== "development",
    crossSubDomainCookies: env.AUTH_COOKIE_DOMAIN
      ? { enabled: true, domain: env.AUTH_COOKIE_DOMAIN }
      : undefined,
  }
}

function domainErrorRejecter(translateDomainError: TranslateDomainError) {
  return async (run: () => Promise<void>): Promise<void> => {
    try {
      await run()
    } catch (error) {
      if (!(error instanceof DomainError)) throw error
      const { status, body } = translateDomainError(error)
      throw new APIError(
        status as ConstructorParameters<typeof APIError>[0],
        body
      )
    }
  }
}
