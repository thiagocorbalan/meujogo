import { ownerMustTransferGroupErrorSchema, type AccountDeletion } from "@meujogo/shared"
import { useRef, type RefObject } from "react"
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { apiDelete, ApiError, isSessionOver, mayHaveBeenWritten } from "../../lib/api-client"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { AccountChangedError, confirmAccount } from "../access/access-query"
import { forgetAccount } from "../access/sign-out"
import { accountQuery } from "./account-queries"

export const NOTHING_DELETED_TEXT = "Outra conta entrou neste navegador. Nenhuma conta foi excluída."
const MAYBE_DELETED_TEXT = "Outra conta entrou neste navegador. Não deu para confirmar se a sua foi excluída."
export const SESSION_OVER_TEXT = "Sua sessão acabou, e a conta não foi excluída. Entre de novo para tentar."

/** The request may have worked: the account was still there, or could not be looked for, when it was last checked. */
export class DeletionNotConfirmedError extends Error {
  constructor(cause: unknown) {
    super("The deletion could not be confirmed", { cause })
    this.name = "DeletionNotConfirmedError"
  }
}

const DELETION_KEY = ["delete-account"]

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isDeletingAccount(client: QueryClient): boolean {
  return client.isMutating({ mutationKey: DELETION_KEY }) > 0
}

export function useDeleteAccount(email: string) {
  const queryClient = useQueryClient()
  const mayBeDeleted = useRef(false)
  return useMutation({
    mutationKey: DELETION_KEY,
    mutationFn: () => deleteAccount(queryClient, email, mayBeDeleted),
    networkMode: "always",
    onSuccess: forgetAccount,
    // Here, and not where it is called, because the new access takes the screen away.
    onError: (error) => {
      if (error instanceof AccountChangedError) {
        toast.error(mayBeDeleted.current ? MAYBE_DELETED_TEXT : NOTHING_DELETED_TEXT)
      } else if (isSessionOver(error)) {
        toast.error(SESSION_OVER_TEXT)
        void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
      }
    },
  })
}

/** Resolves only when the account is gone. */
async function deleteAccount(client: QueryClient, email: string, mayBeDeleted: RefObject<boolean>): Promise<void> {
  try {
    await confirmAccount(client, email)
  } catch (error) {
    // The answer of an earlier try was lost, and the missing session tells what became of it.
    if (mayBeDeleted.current && isSessionOver(error)) return
    throw error
  }
  try {
    await apiDelete("/me")
  } catch (error) {
    if (isSessionOver(error)) return
    mayBeDeleted.current = isOutcomeUnknown(error)
    if (!mayBeDeleted.current) throw error
    try {
      await confirmAccount(client, email)
    } catch (sessionError) {
      if (isSessionOver(sessionError)) return
      throw sessionError instanceof AccountChangedError ? sessionError : new DeletionNotConfirmedError(error)
    }
    throw new DeletionNotConfirmedError(error)
  }
}

/** The API can also fail after the deletion, while it takes the cookie away. */
function isOutcomeUnknown(error: unknown): boolean {
  if (!(error instanceof Error)) return true
  return mayHaveBeenWritten(error) || (error instanceof ApiError && error.status >= 500 && error.code !== "account_busy")
}

/** What the refusal says that the deletion would do now, or `null` when it is not about that. */
export function deletionRefusedAs(error: unknown): AccountDeletion | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === "superadmin_is_protected") return { outcome: "protected" }
  const refusal = ownerMustTransferGroupErrorSchema.safeParse(error)
  return refusal.success ? { outcome: "must_transfer", groups: refusal.data.details.groups } : null
}

export function storeDeletion(client: QueryClient, email: string, deletion: AccountDeletion): void {
  client.setQueryData(accountQuery(email).queryKey, (account) => account && { ...account, deletion })
}
