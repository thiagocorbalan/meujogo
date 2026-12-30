import {
  Global,
  Module,
  type INestApplicationContext,
  type Provider,
} from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { envShape, type Env } from "../../config/env.js"
import { DATABASE, type Database } from "../../db/database.js"
import { toDomainErrorResponse } from "../../http/domain-error-response.js"
import {
  AUTHENTICATE_REQUEST,
  CONFIRM_AUTHENTICATION,
} from "../../kernel/authenticate-request.js"
import { EMAIL_SENDER, type EmailSender } from "../../kernel/email-sender.js"
import { FORGET_SESSION } from "../../kernel/forget-session.js"
import { AUTHORIZE_SUPERADMIN } from "../../kernel/superadmin-access.js"
import { ConsumeSignInCodeQuota } from "./application/consume-sign-in-code-quota.js"
import { DeliverSignInCode } from "./application/deliver-sign-in-code.js"
import { GetCurrentUser } from "./application/get-current-user.js"
import {
  ACCOUNT_NAMES,
  type AccountNames,
} from "./application/ports/account-names.js"
import {
  SESSION_READER,
  type SessionReader,
} from "./application/ports/session-reader.js"
import {
  SIGN_IN_CODE_MAILER,
  type SignInCodeMailer,
} from "./application/ports/sign-in-code-mailer.js"
import {
  SIGN_IN_CODE_RATE_LIMITER,
  type SignInCodeRateLimiter,
} from "./application/ports/sign-in-code-rate-limiter.js"
import { AcceptTotpCode } from "./application/accept-totp-code.js"
import { AuthorizeSuperadmin } from "./application/authorize-superadmin.js"
import { AuthorizeTotpEnrollment } from "./application/authorize-totp-enrollment.js"
import { ConsumeTotpAttempt } from "./application/consume-totp-attempt.js"
import { RenameAccount } from "./application/rename-account.js"
import { AccessWindow } from "./domain/access-window.js"
import {
  TOTP_ATTEMPT_LIMITER,
  type TotpAttemptLimiter,
} from "./application/ports/totp-attempt-limiter.js"
import {
  USED_TOTP_CODES,
  type UsedTotpCodes,
} from "./application/ports/used-totp-codes.js"
import { DrizzleAccountNames } from "./infrastructure/drizzle-account-names.js"
import { DrizzleTotpAttemptLimiter } from "./infrastructure/drizzle-totp-attempt-limiter.js"
import { DrizzleUsedTotpCodes } from "./infrastructure/drizzle-used-totp-codes.js"
import type { TotpUseCases } from "./infrastructure/better-auth/totp-hooks.js"
import { concealTwoFactorRoutes } from "./presentation/conceal-two-factor-routes.js"
import { BetterAuthForgetSession } from "./infrastructure/better-auth-forget-session.js"
import {
  BetterAuthSessionReader,
  withoutRenewal,
} from "./infrastructure/better-auth-session-reader.js"
import { SIGN_IN_CODE_EMAIL_RATE_LIMIT } from "./domain/sign-in-code.js"
import { authDatabase } from "./infrastructure/better-auth/auth-database.js"
import {
  createAuth,
  type Auth,
} from "./infrastructure/better-auth/create-auth.js"
import { DrizzleSignInCodeRateLimiter } from "./infrastructure/drizzle-sign-in-code-rate-limiter.js"
import { EmailSignInCodeMailer } from "./infrastructure/email-sign-in-code-mailer.js"
import {
  withApiErrorBody,
  type FetchHandler,
} from "./presentation/with-api-error-body.js"
import { MeController } from "./presentation/me.controller.js"
import { AUTH_ERROR_RESPONSES } from "./presentation/auth-error-responses.js"

const BETTER_AUTH = Symbol("BetterAuth")
export const AUTH_HTTP_HANDLER = Symbol("AuthHttpHandler")
const ENV = Symbol("Env")
const TOTP_USE_CASES = Symbol("TotpUseCases")

function envFrom(config: ConfigService<Env, true>): Env {
  const names = envShape.keyof().options
  return Object.fromEntries(
    names.map((name) => [name, config.get(name)])
  ) as Env
}

const providers: Provider[] = [
  { provide: ENV, inject: [ConfigService], useFactory: envFrom },
  {
    provide: SIGN_IN_CODE_MAILER,
    inject: [EMAIL_SENDER],
    useFactory: (emails: EmailSender) => new EmailSignInCodeMailer(emails),
  },
  {
    provide: SIGN_IN_CODE_RATE_LIMITER,
    inject: [DATABASE],
    useFactory: (db: Database) =>
      new DrizzleSignInCodeRateLimiter(db, SIGN_IN_CODE_EMAIL_RATE_LIMIT),
  },
  {
    provide: ConsumeSignInCodeQuota,
    inject: [SIGN_IN_CODE_RATE_LIMITER],
    useFactory: (limiter: SignInCodeRateLimiter) =>
      new ConsumeSignInCodeQuota(limiter),
  },
  {
    provide: DeliverSignInCode,
    inject: [SIGN_IN_CODE_MAILER],
    useFactory: (mailer: SignInCodeMailer) => new DeliverSignInCode(mailer),
  },
  {
    provide: AccessWindow,
    inject: [ENV],
    useFactory: (env: Env) => new AccessWindow(env.ADMIN_ACCESS_WINDOW_SECONDS),
  },
  {
    provide: TOTP_ATTEMPT_LIMITER,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleTotpAttemptLimiter(db),
  },
  {
    provide: USED_TOTP_CODES,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleUsedTotpCodes(db),
  },
  {
    provide: TOTP_USE_CASES,
    inject: [AccessWindow, TOTP_ATTEMPT_LIMITER, USED_TOTP_CODES],
    useFactory: (
      window: AccessWindow,
      attempts: TotpAttemptLimiter,
      usedCodes: UsedTotpCodes
    ): TotpUseCases => ({
      authorizeEnrollment: new AuthorizeTotpEnrollment(window),
      consumeAttempt: new ConsumeTotpAttempt(attempts),
      acceptCode: new AcceptTotpCode(attempts, usedCodes),
    }),
  },
  {
    provide: BETTER_AUTH,
    inject: [
      DATABASE,
      ENV,
      ConsumeSignInCodeQuota,
      DeliverSignInCode,
      TOTP_USE_CASES,
    ],
    useFactory: (
      db: Database,
      env: Env,
      consumeSignInCodeQuota: ConsumeSignInCodeQuota,
      deliverSignInCode: DeliverSignInCode,
      totp: TotpUseCases
    ) =>
      createAuth({
        database: authDatabase(db),
        env,
        consumeSignInCodeQuota,
        deliverSignInCode,
        totp,
        translateDomainError: (error) =>
          toDomainErrorResponse(error, AUTH_ERROR_RESPONSES),
      }),
  },
  {
    provide: SESSION_READER,
    inject: [BETTER_AUTH],
    useFactory: (auth: Auth) => new BetterAuthSessionReader(auth.api),
  },
  {
    provide: GetCurrentUser,
    inject: [SESSION_READER],
    useFactory: (sessions: SessionReader) => new GetCurrentUser(sessions),
  },
  {
    provide: ACCOUNT_NAMES,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleAccountNames(db),
  },
  {
    provide: RenameAccount,
    inject: [ACCOUNT_NAMES],
    useFactory: (accounts: AccountNames) => new RenameAccount(accounts),
  },
  {
    provide: AUTH_HTTP_HANDLER,
    inject: [BETTER_AUTH, SESSION_READER],
    useFactory: (auth: Auth, sessions: SessionReader): FetchHandler =>
      withApiErrorBody(concealTwoFactorRoutes(auth.handler, sessions)),
  },
  {
    provide: FORGET_SESSION,
    inject: [BETTER_AUTH],
    useFactory: (auth: Auth) => new BetterAuthForgetSession(auth.api),
  },
  { provide: AUTHENTICATE_REQUEST, useExisting: GetCurrentUser },
  {
    provide: CONFIRM_AUTHENTICATION,
    inject: [BETTER_AUTH],
    useFactory: (auth: Auth) =>
      new GetCurrentUser(new BetterAuthSessionReader(withoutRenewal(auth.api))),
  },
  {
    provide: AUTHORIZE_SUPERADMIN,
    inject: [SESSION_READER, AccessWindow],
    useFactory: (sessions: SessionReader, window: AccessWindow) =>
      new AuthorizeSuperadmin(sessions, window),
  },
]

@Global()
@Module({
  controllers: [MeController],
  providers,
  exports: [
    AUTHENTICATE_REQUEST,
    CONFIRM_AUTHENTICATION,
    AUTHORIZE_SUPERADMIN,
    FORGET_SESSION,
  ],
})
export class AuthModule {
  static httpHandler(app: INestApplicationContext): FetchHandler {
    return app.get<FetchHandler>(AUTH_HTTP_HANDLER, { strict: false })
  }
}
