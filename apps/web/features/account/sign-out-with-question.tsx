import { useRef, useState } from "react"
import { Icon } from "@meujogo/ui/components/icon"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { Button } from "@meujogo/ui/components/ui/button"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CONNECTION_ERROR_TEXT, isSessionOver } from "../../lib/api-client"
import { AccountChangedError, confirmAccount } from "../access/access-query"
import { forgetAccount, signOut } from "../access/sign-out"
import { SaveButton } from "../forms/save-button"

/** Its message is for the person. */
class SignOutFailedError extends Error {}

export function SignOutWithQuestion({ email }: { email: string }) {
  const [isAsking, setIsAsking] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const queryClient = useQueryClient()
  const leaving = useMutation({
    mutationFn: async () => {
      try {
        await confirmAccount(queryClient, email)
      } catch (error) {
        if (!isSessionOver(error)) throw error
        forgetAccount()
        return
      }
      const failure = await signOut()
      if (failure) throw new SignOutFailedError(failure.kind === "refused" ? failure.text : CONNECTION_ERROR_TEXT)
    },
    networkMode: "always",
    onError: (error) => {
      if (error instanceof AccountChangedError) {
        toast.error("Outra conta entrou neste navegador. A sessão dela continua aberta.")
        setIsAsking(false)
      }
    },
  })
  // The browser still takes a moment to open the sign-in.
  const isLeaving = leaving.isPending || leaving.isSuccess

  function ask() {
    leaving.reset()
    setIsAsking(true)
  }

  return (
    <>
      <Button ref={buttonRef} variant="ghost" onClick={ask}>
        <Icon path={iconPath("sign-out")} />
        Sair
      </Button>
      <AlertDialog open={isAsking} onOpenChange={(open) => (open || isLeaving ? undefined : setIsAsking(false))}>
        <AlertDialogContent finalFocus={buttonRef}>
          <AlertDialogHeader>
            <AlertDialogTitle>Sair do Meu Jogo?</AlertDialogTitle>
          </AlertDialogHeader>
          {leaving.error && !(leaving.error instanceof AccountChangedError) ? (
            <ErrorMessage>
              {leaving.error instanceof SignOutFailedError ? leaving.error.message : CONNECTION_ERROR_TEXT}
            </ErrorMessage>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isLeaving}>Cancelar</AlertDialogCancel>
            <SaveButton isSaving={isLeaving} onClick={() => leaving.mutate()}>
              Sair
            </SaveButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
