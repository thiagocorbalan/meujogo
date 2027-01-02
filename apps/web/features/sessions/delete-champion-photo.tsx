import type { ComponentProps } from "react"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { SaveFailure } from "../courts/save-failure"
import { SaveButton } from "../forms/save-button"
import { useDeleteChampionPhoto } from "./champion-photo-queries"
import { isSavingSession } from "./session-queries"

type DeleteChampionPhotoProps = {
  slug: string
  sessionId: string
  accountId: string
  isOpen: boolean
  onClose: () => void
  finalFocus: ComponentProps<typeof AlertDialogContent>["finalFocus"]
}

export function DeleteChampionPhoto({ slug, sessionId, accountId, isOpen, onClose, finalFocus }: DeleteChampionPhotoProps) {
  const queryClient = useQueryClient()
  const deletion = useDeleteChampionPhoto({ slug, sessionId, accountId })

  function close() {
    deletion.reset()
    onClose()
  }

  function confirm() {
    if (isSavingSession(queryClient, slug)) return
    deletion.mutate(undefined, {
      onSuccess: () => {
        toast.success("Foto do campeão apagada.")
        close()
      },
    })
  }

  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => (open || deletion.isPending ? undefined : close())}>
      <AlertDialogContent finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>Apagar a foto do campeão?</AlertDialogTitle>
          <AlertDialogDescription>Ela some do resultado e do Hall da Fama, para todo o grupo.</AlertDialogDescription>
        </AlertDialogHeader>
        {deletion.error ? <SaveFailure error={deletion.error} /> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deletion.isPending}>Cancelar</AlertDialogCancel>
          <SaveButton variant="destructive" isSaving={deletion.isPending} onClick={confirm}>
            Apagar
          </SaveButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
