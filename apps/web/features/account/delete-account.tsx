import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import type { Account, AccountGroup } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { errorText, isSessionOver } from "../../lib/api-client"
import { AccountChangedError } from "../access/access-query"
import { SaveButton } from "../forms/save-button"
import { focusTitle } from "../navigation/focus-title"
import {
  DeletionChangedError,
  DeletionNotConfirmedError,
  latestAfter,
  useAccountDeletion,
  type AskableDeletion,
} from "./account-deletion"

const PROTECTED_TEXT = "Esta conta não pode ser excluída por aqui."

/** What the open question says, which is what the person agrees to. */
type Shown = Account & { deletion: AskableDeletion }

type DeleteAccountProps = {
  email: string
  /** Without the button, but still here to close the question that the API refused. */
  isProtected: boolean
}

export function DeleteAccount({ email, isProtected }: DeleteAccountProps) {
  const [shown, setShown] = useState<Shown | null>(null)
  const [isAsking, setIsAsking] = useState(false)
  const [wasRefused, setWasRefused] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const isGone = useRef(false)
  const { reading, deletion, isDeletingNow } = useAccountDeletion(email)
  // The browser still takes a moment to open the sign-in.
  const isDeleting = deletion.isPending || deletion.isSuccess || isSessionOver(deletion.error)
  const question = shown?.deletion ?? { outcome: "free" }
  const mustTransfer = question.outcome === "must_transfer"

  // The button that was tapped goes away, and the keyboard with it.
  useEffect(() => {
    if (wasRefused && mustTransfer && !isDeleting) cancelRef.current?.focus()
  }, [wasRefused, mustTransfer, isDeleting])

  function ask() {
    if (reading.isPending) return
    reading.mutate(undefined, {
      onSuccess: (account) => {
        deletion.reset()
        setWasRefused(false)
        show(account)
      },
    })
  }

  function show(account: Account) {
    const { deletion: latest } = account
    if (latest.outcome === "protected") {
      // An open question decides where the focus goes when it closes.
      isGone.current = isAsking
      if (!isAsking) focusTitle()
      setIsAsking(false)
      toast.info(PROTECTED_TEXT)
      return
    }
    setShown({ ...account, deletion: latest })
    setIsAsking(true)
  }

  function confirm() {
    if (!shown || isDeletingNow()) return
    const { error } = deletion
    // What was just read again is already on the screen.
    const isUpToDate = error === null || (error instanceof DeletionChangedError && error.latest !== null)
    deletion.mutate({ shown, isUpToDate }, { onError: (failure) => showRefusal(shown, failure) })
  }

  function showRefusal(confirmed: Shown, error: Error) {
    if (error instanceof AccountChangedError) setIsAsking(false)
    const latest = latestAfter(error, confirmed)
    if (!latest) return
    setWasRefused(true)
    show(latest)
  }

  function returnFocus() {
    if (!isGone.current) return buttonRef.current
    queueMicrotask(focusTitle)
    return false
  }

  const readingFailure = failureText(reading.error)
  // A refusal to pass the group on is already what the question says.
  const failure = mustTransfer && !(deletion.error instanceof DeletionChangedError) ? null : failureText(deletion.error)
  const alertRole = wasRefused ? "alert" : undefined

  return (
    <>
      {isProtected ? null : (
        <>
          <SaveButton ref={buttonRef} variant="destructive" isSaving={reading.isPending} onClick={ask}>
            <Icon path={iconPath("delete")} />
            Excluir minha conta
          </SaveButton>
          {readingFailure ? <ErrorMessage>{readingFailure}</ErrorMessage> : null}
        </>
      )}
      <AlertDialog open={isAsking} onOpenChange={(isOpen) => (isOpen || isDeleting ? undefined : setIsAsking(false))}>
        <AlertDialogContent finalFocus={returnFocus} className="wrap-anywhere">
          <AlertDialogHeader>
            <AlertDialogTitle>{titleOf(question)}</AlertDialogTitle>
            <AlertDialogDescription render={<div />} className="flex flex-col gap-3">
              {mustTransfer ? (
                // It changed under the person's hands, so it is read out.
                <p role={alertRole}>{transferText(question.groups)}</p>
              ) : (
                <>
                  {question.outcome === "closes_groups" ? (
                    <p role={alertRole} className="font-semibold text-foreground">{closingText(question.groups)}</p>
                  ) : null}
                  <p>
                    Seus dados de conta são apagados, sem volta. Nos grupos, seu jogador fica no histórico como Jogador
                    removido.
                  </p>
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {failure ? <ErrorMessage>{failure}</ErrorMessage> : null}
          <AlertDialogFooter className={mustTransfer && question.groups.length > 1 ? "sm:flex-col-reverse" : undefined}>
            <AlertDialogCancel ref={cancelRef} disabled={isDeleting}>
              {mustTransfer ? "Fechar" : "Cancelar"}
            </AlertDialogCancel>
            {mustTransfer ? (
              question.groups.map(({ id, slug, name }) => (
                <Link
                  key={id}
                  href={`/g/${slug}/manage/members`}
                  className={buttonVariants({
                    // Only one primary button per screen.
                    variant: question.groups.length > 1 ? "secondary" : "default",
                    className: "h-auto min-h-button py-2 text-center whitespace-normal",
                  })}
                >
                  {question.groups.length > 1 ? `Membros do ${name}` : "Ver membros"}
                </Link>
              ))
            ) : (
              <SaveButton variant="destructive" isSaving={isDeleting} onClick={confirm}>
                Excluir conta
              </SaveButton>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function titleOf(question: AskableDeletion): string {
  if (question.outcome !== "must_transfer") return "Excluir sua conta?"
  return question.groups.length > 1 ? "Passe os grupos antes" : "Passe o grupo antes"
}

function transferText(groups: readonly AccountGroup[]): string {
  return `Passe ${listed(groups, "o")} para outra pessoa antes de excluir a conta.`
}

function closingText(groups: readonly AccountGroup[]): string {
  const ending = groups.length > 1 ? "os grupos são encerrados" : "o grupo é encerrado"
  return `Só você tem conta ${listed(groups, "no")}. Ao excluir a sua, ${ending}.`
}

/** "o Racha do Bolinha e o Pelada de quinta". */
function listed(groups: readonly AccountGroup[], article: "o" | "no"): string {
  const names = groups.map(({ name }) => `${article} ${name}`)
  return new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(names)
}

/** `null` for what a notice already said. */
function failureText(error: Error | null): string | null {
  if (!error || error instanceof AccountChangedError || isSessionOver(error)) return null
  if (error instanceof DeletionChangedError) return error.message
  if (error instanceof DeletionNotConfirmedError) {
    return "Não deu para confirmar se a conta foi excluída. Tenta de novo em instantes."
  }
  return errorText(error)
}
