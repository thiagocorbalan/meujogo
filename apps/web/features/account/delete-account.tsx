import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import type { Account, AccountDeletion, AccountGroup } from "@meujogo/shared"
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
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { errorText, isSessionOver } from "../../lib/api-client"
import { AccountChangedError } from "../access/access-query"
import { SaveButton } from "../forms/save-button"
import { focusTitle } from "../navigation/focus-title"
import { rereadAccount } from "./account-queries"
import {
  deletionRefusedAs,
  DeletionNotConfirmedError,
  isDeletingAccount,
  NOTHING_DELETED_TEXT,
  SESSION_OVER_TEXT,
  storeDeletion,
  useDeleteAccount,
} from "./account-deletion"

const PROTECTED_TEXT = "Esta conta não pode ser excluída por aqui."

type Question = Exclude<AccountDeletion, { outcome: "protected" }>

type DeleteAccountProps = {
  email: string
  /** Without the button, but still here to close the question that the API refused. */
  isProtected: boolean
}

export function DeleteAccount({ email, isProtected }: DeleteAccountProps) {
  const queryClient = useQueryClient()
  const [question, setQuestion] = useState<Question>({ outcome: "free" })
  const [isAsking, setIsAsking] = useState(false)
  const [wasRefused, setWasRefused] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const isGone = useRef(false)
  const reading = useMutation({
    mutationFn: () => rereadAccount(queryClient, email),
    networkMode: "always",
    // Here, and not where it is called, because the new access takes the screen away.
    onError: (error) => {
      if (error instanceof AccountChangedError) toast.error(NOTHING_DELETED_TEXT)
    },
  })
  const deletion = useDeleteAccount(email)
  // The browser still takes a moment to open the sign-in.
  const isDeleting = deletion.isPending || deletion.isSuccess

  // The button that was tapped goes away, and the keyboard with it.
  useEffect(() => {
    if (wasRefused && !isDeleting) cancelRef.current?.focus()
  }, [wasRefused, isDeleting])

  function ask() {
    if (reading.isPending) return
    reading.mutate(undefined, { onSuccess: open })
  }

  function open({ deletion: latest }: Account) {
    if (latest.outcome === "protected") {
      toast.info(PROTECTED_TEXT)
      focusTitle()
      return
    }
    deletion.reset()
    setWasRefused(false)
    setQuestion(latest)
    setIsAsking(true)
  }

  function confirm() {
    if (isDeletingAccount(queryClient)) return
    deletion.mutate(undefined, { onError: showRefusal })
  }

  function showRefusal(error: Error) {
    const refusedAs = deletionRefusedAs(error)
    if (!refusedAs) return
    storeDeletion(queryClient, email, refusedAs)
    if (refusedAs.outcome === "protected") {
      isGone.current = true
      setIsAsking(false)
      toast.info(PROTECTED_TEXT)
      return
    }
    setQuestion(refusedAs)
    setWasRefused(true)
  }

  function returnFocus() {
    if (!isGone.current) return buttonRef.current
    queueMicrotask(focusTitle)
    return false
  }

  const mustTransfer = question.outcome === "must_transfer"
  const failure = mustTransfer ? null : deletion.error

  return (
    <>
      {isProtected ? null : (
        <>
          <SaveButton ref={buttonRef} variant="destructive" isSaving={reading.isPending} onClick={ask}>
            <Icon path={iconPath("delete")} />
            Excluir minha conta
          </SaveButton>
          {reading.error ? <ErrorMessage>{errorText(reading.error)}</ErrorMessage> : null}
        </>
      )}
      <AlertDialog open={isAsking} onOpenChange={(isOpen) => (isOpen || isDeleting ? undefined : setIsAsking(false))}>
        <AlertDialogContent finalFocus={returnFocus} className="wrap-anywhere">
          <AlertDialogHeader>
            <AlertDialogTitle>{titleOf(question)}</AlertDialogTitle>
            <AlertDialogDescription render={<div />} className="flex flex-col gap-3">
              {mustTransfer ? (
                // The question changed under the person's hands, so it is read out.
                <p role={wasRefused ? "alert" : undefined}>{transferText(question.groups)}</p>
              ) : (
                <>
                  {question.outcome === "closes_groups" ? (
                    <p className="font-semibold text-foreground">{closingText(question.groups)}</p>
                  ) : null}
                  <p>
                    Seus dados de conta são apagados, sem volta. Nos grupos, seu jogador fica no histórico como Jogador
                    removido.
                  </p>
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {failure ? <ErrorMessage>{failureText(failure)}</ErrorMessage> : null}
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

function titleOf(question: Question): string {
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

function failureText(error: Error): string {
  if (error instanceof DeletionNotConfirmedError) {
    return "Não deu para confirmar se a conta foi excluída. Tenta de novo em instantes."
  }
  return isSessionOver(error) ? SESSION_OVER_TEXT : errorText(error)
}
