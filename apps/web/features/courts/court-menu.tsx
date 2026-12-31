"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import type { Venue } from "@meujogo/shared"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@meujogo/ui/components/ui/dropdown-menu"
import { iconPath } from "@meujogo/ui/icons"
import { useQueryClient } from "@tanstack/react-query"
import { ApiError } from "../../lib/api-client"
import { useAccountId } from "../access/access-query"
import { SaveButton } from "../forms/save-button"
import { courtsScreenPath } from "./court-names"
import { archiveCourt, deleteCourt, isSavingCourts, storeCourt, useCourtsMutation, useIsSavingCourts } from "./court-queries"
import { SaveFailure } from "./save-failure"

type Action = "archive" | "delete"
type Question = Action | "has-sessions" | "is-default"

const BLOCKED: Readonly<Record<string, Question>> = {
  venue_has_sessions: "has-sessions",
  default_venue_required: "is-default",
}

type CourtMenuProps = { slug: string; court: Venue; onDeleted: () => void }

/** Archive and delete a court, from the header. */
export function CourtMenu({ slug, court, onDeleted }: CourtMenuProps) {
  const queryClient = useQueryClient()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [asked, setAsked] = useState<Action>("archive")
  const [question, setQuestion] = useState<Question>("archive")
  const [isAsking, setIsAsking] = useState(false)
  const isSaving = useIsSavingCourts(slug)
  const accountId = useAccountId()
  const archiving = useCourtsMutation(slug, {
    unsaved: "A quadra não foi arquivada.",
    write: async () => storeCourt(queryClient, slug, await archiveCourt(slug, court.id), accountId),
  })
  const deletion = useCourtsMutation(slug, {
    unsaved: "A quadra não foi excluída.",
    write: () => deleteCourt(slug, court.id),
  })
  const failure = question === "delete" ? deletion.error : question === "is-default" ? null : archiving.error
  const isStuck = question === "is-default" || (question === "has-sessions" && court.isArchived)

  function ask(action: Action) {
    if (isSaving) return
    archiving.reset()
    deletion.reset()
    setAsked(action)
    setQuestion(court.isDefault ? "is-default" : action)
    setIsAsking(true)
  }

  function offerWayOut(error: Error) {
    const next = error instanceof ApiError && error.code ? BLOCKED[error.code] : undefined
    if (next) setQuestion(next)
  }

  function confirm() {
    if (isSavingCourts(queryClient, slug)) return
    if (question === "delete") deletion.mutate(undefined, { onSuccess: onDeleted, onError: offerWayOut })
    else archiving.mutate(undefined, { onSuccess: () => setIsAsking(false), onError: offerWayOut })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<HeaderButton ref={triggerRef} icon={iconPath("more-vertical")} label="Mais opções" />}
        />
        <DropdownMenuContent align="end" className="min-w-44">
          {court.isArchived ? null : (
            <DropdownMenuItem className="min-h-11" onClick={() => ask("archive")}>
              Arquivar
            </DropdownMenuItem>
          )}
          <DropdownMenuItem variant="destructive" className="min-h-11" onClick={() => ask("delete")}>
            Excluir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={isAsking} onOpenChange={(open) => (open || isSaving ? undefined : setIsAsking(false))}>
        <AlertDialogContent finalFocus={triggerRef}>
          <AlertDialogHeader>
            <AlertDialogTitle>{TITLES[question]}</AlertDialogTitle>
            <AlertDialogDescription>{descriptionOf(question, asked, court.isArchived)}</AlertDialogDescription>
          </AlertDialogHeader>
          {failure ? <SaveFailure error={failure} /> : null}
          {isStuck ? (
            <AlertDialogFooter>
              <AlertDialogCancel>Fechar</AlertDialogCancel>
              {question === "is-default" ? (
                <Link href={courtsScreenPath(slug)} className={buttonVariants()}>
                  Ver quadras
                </Link>
              ) : null}
            </AlertDialogFooter>
          ) : (
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isSaving}>Cancelar</AlertDialogCancel>
              <SaveButton
                variant={question === "delete" ? "destructive" : "default"}
                isSaving={isSaving}
                onClick={confirm}
              >
                {question === "delete" ? "Excluir" : "Arquivar"}
              </SaveButton>
            </AlertDialogFooter>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

const TITLES: Record<Question, string> = {
  archive: "Arquivar essa quadra?",
  delete: "Excluir essa quadra?",
  "has-sessions": "Essa quadra tem jogos no histórico",
  "is-default": "Essa é a quadra padrão",
}

function descriptionOf(question: Question, asked: Action, isArchived: boolean): string {
  if (question === "archive") return "Ela sai da lista e o histórico fica."
  if (question === "delete") return "O cadastro e os coletes dela somem de vez."
  if (question === "is-default") return `Marque outra como padrão antes de ${asked === "delete" ? "excluir" : "arquivar"}.`
  return isArchived
    ? "Não dá para excluir. Ela já está arquivada e o histórico fica."
    : "Dá para arquivar: ela sai da lista e o histórico fica."
}
