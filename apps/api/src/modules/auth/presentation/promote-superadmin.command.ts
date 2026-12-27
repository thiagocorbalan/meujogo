import type {
  PromoteSuperadmin,
  PromotionOutcome,
} from "../application/promote-superadmin.js"
import {
  AccountNotFoundError,
  AnotherSuperadminError,
  InvalidEmailAddressError,
} from "../domain/auth-errors.js"

export interface CommandResult {
  exitCode: number
  message: string
}

const USAGE = "Uso: corepack pnpm --filter @meujogo/api admin:promote <e-mail>"

const SUCCESS: Record<PromotionOutcome, string> = {
  promoted:
    "Pronto: a conta é superadmin, e as sessões dela foram encerradas. Entre de novo e cadastre o autenticador.",
  already_superadmin: "A conta já era superadmin. Nada mudou.",
}

export async function promoteSuperadminCommand(
  args: string[],
  promoteSuperadmin: Pick<PromoteSuperadmin, "execute">
): Promise<CommandResult> {
  const [email, ...others] = args
  if (!email || others.length > 0) return failure(USAGE)
  try {
    const outcome = await promoteSuperadmin.execute(email)
    return { exitCode: 0, message: SUCCESS[outcome] }
  } catch (error) {
    return failure(explain(error))
  }
}

function failure(message: string): CommandResult {
  return { exitCode: 1, message }
}

function explain(error: unknown): string {
  if (error instanceof InvalidEmailAddressError) return USAGE
  if (error instanceof AccountNotFoundError) {
    return "Não há conta com este e-mail. Entre no app uma vez e tente de novo."
  }
  if (error instanceof AnotherSuperadminError) {
    return "Já existe outro superadmin, e só pode haver um."
  }
  return `O banco recusou a promoção (${databaseCode(error)}).`
}

// Driver messages can carry connection details, so only the code is shown.
function databaseCode(error: unknown): string {
  const cause = error instanceof Error ? (error.cause ?? error) : error
  const code = (cause as { code?: unknown } | undefined)?.code
  return typeof code === "string" ? code : "erro desconhecido"
}
