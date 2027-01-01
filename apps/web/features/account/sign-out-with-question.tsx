import { useRef, useState } from "react"
import { Icon } from "@meujogo/ui/components/icon"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { Button } from "@meujogo/ui/components/ui/button"
import { iconPath } from "@meujogo/ui/icons"
import { UnsentQuestion } from "../access/unsent-question"
import { useSignOut } from "../access/use-sign-out"
import { SaveButton } from "../forms/save-button"

export function SignOutWithQuestion({ accountId }: { accountId: string }) {
  const [isAsking, setIsAsking] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  // Whatever keeps the person here is told by itself, and the question has nothing left to ask.
  const signingOut = useSignOut(accountId, { onStay: () => setIsAsking(false) })
  const { isLeaving, leave } = signingOut

  return (
    <>
      <Button ref={buttonRef} variant="ghost" onClick={() => setIsAsking(true)}>
        <Icon path={iconPath("sign-out")} />
        Sair
      </Button>
      <AlertDialog open={isAsking} onOpenChange={(open) => (open || isLeaving ? undefined : setIsAsking(false))}>
        <AlertDialogContent finalFocus={buttonRef}>
          <AlertDialogHeader>
            <AlertDialogTitle>Sair do Meu Jogo?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isLeaving}>Cancelar</AlertDialogCancel>
            <SaveButton isSaving={isLeaving} onClick={leave}>
              Sair
            </SaveButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <UnsentQuestion signingOut={signingOut} finalFocus={() => buttonRef.current} />
    </>
  )
}
