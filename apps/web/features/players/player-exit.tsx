"use client"

import { useRef, useState } from "react"
import type { PlayerWithAttributes } from "@meujogo/shared"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { Button } from "@meujogo/ui/components/ui/button"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { ApiError, errorText } from "../../lib/api-client"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { displayName } from "./player-names"
import {
  deactivatePlayer,
  deletePlayer,
  isPlayerRemoved,
  reactivatePlayer,
  useIsSavingPlayers,
  usePlayersMutation,
} from "./player-queries"
import { SaveButton } from "../forms/save-button"

type Question = "deactivate" | "delete" | "has-history"

type PlayerExitProps = {
  slug: string
  player: PlayerWithAttributes
  /** The player changed status or is gone, or nothing can be done with them any more. */
  onDone: () => void
}

/** Deactivate, reactivate and delete a player. */
export function PlayerExit({ slug, player, onDone }: PlayerExitProps) {
  const [question, setQuestion] = useState<Question>("deactivate")
  const [isAsking, setIsAsking] = useState(false)
  const isDone = useRef(false)
  const isSaving = useIsSavingPlayers(slug)
  const deactivation = usePlayersMutation(slug, {
    unsaved: "O cadastro não foi inativado.",
    write: () => deactivatePlayer(slug, player.id),
  })
  const reactivation = usePlayersMutation(slug, {
    unsaved: "O cadastro não foi reativado.",
    write: () => reactivatePlayer(slug, player.id),
  })
  const deletion = usePlayersMutation(slug, {
    unsaved: "O cadastro não foi excluído.",
    write: () => deletePlayer(slug, player.id),
  })
  const name = displayName(player)
  const isInactive = player.status === "inactive"
  const isDeleting = question === "delete"
  const failure = isDeleting ? deletion.error : deactivation.error

  function ask(next: Question) {
    deactivation.reset()
    deletion.reset()
    setQuestion(next)
    setIsAsking(true)
  }

  function finish(text: string) {
    leave()
    toast.success(text)
  }

  function leave() {
    isDone.current = true
    setIsAsking(false)
    onDone()
  }

  function leaveIfRemoved(error: Error) {
    if (!isPlayerRemoved(error)) return
    leave()
    toast.error(errorText(error))
  }

  function confirm() {
    if (!isDeleting) {
      deactivation.mutate(undefined, { onSuccess: () => finish(`Cadastro de ${name} inativado.`), onError: leaveIfRemoved })
      return
    }
    deletion.mutate(undefined, {
      onSuccess: () => finish(`Cadastro de ${name} excluído.`),
      onError: (error) => {
        if (error instanceof ApiError && error.code === "player_has_history") setQuestion("has-history")
        leaveIfRemoved(error)
      },
    })
  }

  return (
    <div className="flex flex-col gap-2 border-t border-line pt-6">
      {isInactive ? (
        <>
          {reactivation.error ? <ErrorMessage>{errorText(reactivation.error)}</ErrorMessage> : null}
          <SaveButton
            variant="secondary"
            isSaving={reactivation.isPending}
            disabled={isSaving}
            onClick={() =>
              reactivation.mutate(undefined, {
                onSuccess: () => finish(`Cadastro de ${name} reativado.`),
                onError: leaveIfRemoved,
              })
            }
          >
            Reativar
          </SaveButton>
        </>
      ) : (
        <Button variant="destructive" disabled={isSaving} onClick={() => ask("deactivate")}>
          Inativar
        </Button>
      )}
      <Button variant="destructive" disabled={isSaving} onClick={() => ask("delete")}>
        Excluir
      </Button>

      <AlertDialog open={isAsking} onOpenChange={(open) => (open || isSaving ? undefined : setIsAsking(false))}>
        <AlertDialogContent
          // Once done, the sheet closes too and decides where the focus goes.
          finalFocus={() => !isDone.current}
          className="wrap-anywhere"
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{titleOf(question, name)}</AlertDialogTitle>
            <AlertDialogDescription>{descriptionOf(question, isInactive)}</AlertDialogDescription>
          </AlertDialogHeader>
          {failure ? <ErrorMessage>{errorText(failure)}</ErrorMessage> : null}
          {question === "has-history" && isInactive ? (
            <AlertDialogFooter>
              <AlertDialogCancel>Fechar</AlertDialogCancel>
            </AlertDialogFooter>
          ) : (
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isSaving}>Cancelar</AlertDialogCancel>
              <SaveButton variant="destructive" isSaving={isSaving} onClick={confirm}>
                {isDeleting ? "Excluir" : "Inativar"}
              </SaveButton>
            </AlertDialogFooter>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function titleOf(question: Question, name: string): string {
  if (question === "has-history") return `${name} tem jogos no histórico`
  return question === "delete" ? `Excluir ${name}?` : `Inativar ${name}?`
}

function descriptionOf(question: Question, isInactive: boolean): string {
  if (question === "delete") return "O cadastro e a foto somem de vez."
  if (question === "deactivate") return "A pessoa sai das listas e o histórico fica."
  return isInactive
    ? "Não dá para excluir. O cadastro já está inativo e o histórico fica."
    : "Dá para inativar: a pessoa sai das listas e o histórico fica."
}
