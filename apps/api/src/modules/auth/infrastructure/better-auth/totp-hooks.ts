import { getSessionFromCtx, isAPIError } from "better-auth/api"
import type { GenericEndpointContext } from "better-auth"
import type { AcceptTotpCode } from "../../application/accept-totp-code.js"
import type { AuthorizeTotpEnrollment } from "../../application/authorize-totp-enrollment.js"
import type { ConsumeTotpAttempt } from "../../application/consume-totp-attempt.js"
import type { AuthSession } from "../../domain/auth-session.js"
import {
  toAuthSession,
  type BetterAuthSession,
} from "../auth-session-mapper.js"

export const ENABLE_TOTP_PATH = "/two-factor/enable"
export const VERIFY_TOTP_PATH = "/two-factor/verify-totp"

export interface TotpUseCases {
  authorizeEnrollment: Pick<AuthorizeTotpEnrollment, "execute">
  consumeAttempt: Pick<ConsumeTotpAttempt, "execute">
  acceptCode: Pick<AcceptTotpCode, "execute">
}

type AfterHookContext = GenericEndpointContext & {
  context: { returned?: unknown }
}

export async function guardTotpRoute(
  ctx: GenericEndpointContext,
  totp: TotpUseCases
): Promise<void> {
  if (ctx.path === ENABLE_TOTP_PATH) {
    totp.authorizeEnrollment.execute(await sessionOf(ctx))
  }
  if (ctx.path === VERIFY_TOTP_PATH) {
    await totp.consumeAttempt.execute(await sessionOf(ctx))
  }
}

export async function recordTotpVerification(
  ctx: AfterHookContext,
  totp: TotpUseCases
): Promise<void> {
  if (ctx.path !== VERIFY_TOTP_PATH) return
  const { newSession, session, returned, internalAdapter } = ctx.context
  // Confirming the enrollment replaces the session of the request.
  const verified = newSession ?? session
  if (isAPIError(returned) || !verified) return
  await totp.acceptCode.execute(verified.user.id, String(ctx.body?.code))
  await internalAdapter.updateSession(verified.session.token, {
    totpVerifiedAt: new Date(),
  })
}

async function sessionOf(
  ctx: GenericEndpointContext
): Promise<AuthSession | null> {
  const session = await getSessionFromCtx(ctx)
  return session ? toAuthSession(session as BetterAuthSession) : null
}
