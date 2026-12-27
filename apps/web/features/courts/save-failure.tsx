import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { errorText, isSessionOver } from "../../lib/api-client"

type SaveFailureProps = {
  error: unknown
  /** What did work, or what is known, before the reason. */
  context?: string
}

/** Why a write failed. The sign-in opens in another tab, because leaving this one loses what was typed. */
export function SaveFailure({ error, context }: SaveFailureProps) {
  const needsSignIn = isSessionOver(error)
  const reason = needsSignIn ? "Sua sessão acabou. Entre em outra aba e volte aqui para tentar de novo." : errorText(error)

  return (
    <>
      <ErrorMessage>{context ? `${context} ${reason}` : reason}</ErrorMessage>
      {needsSignIn ? (
        <a href="/sign-in" target="_blank" rel="noopener" className={buttonVariants({ variant: "secondary" })}>
          Entrar em outra aba
        </a>
      ) : null}
    </>
  )
}
