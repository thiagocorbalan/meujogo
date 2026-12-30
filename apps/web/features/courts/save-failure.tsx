import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { errorText, isSessionOver } from "../../lib/api-client"

type SaveFailureProps = {
  /** Of the reason, for a control that it describes. */
  id?: string
  error: unknown
  /** What did work, or what is known, before the reason. */
  context?: string
}

/** Why a write failed. The sign-in opens in another tab, because leaving this one loses what was typed. */
export function SaveFailure({ id, error, context }: SaveFailureProps) {
  const reason = failureReason(error)

  return (
    <>
      <ErrorMessage id={id}>{context ? `${context} ${reason}` : reason}</ErrorMessage>
      {isSessionOver(error) ? (
        <a href="/sign-in" target="_blank" rel="noopener" className={buttonVariants({ variant: "secondary" })}>
          Entrar em outra aba
        </a>
      ) : null}
    </>
  )
}

export function failureReason(error: unknown): string {
  if (isSessionOver(error)) return "Sua sessão acabou. Entre em outra aba e volte aqui para tentar de novo."
  return errorText(error)
}
