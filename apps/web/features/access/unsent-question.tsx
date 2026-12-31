import { useState } from "react"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { useSettled } from "../../lib/use-settled"
import { SaveButton } from "../forms/save-button"
import type { useSignOut } from "./use-sign-out"

type UnsentQuestionProps = { signingOut: ReturnType<typeof useSignOut>; finalFocus: () => HTMLElement | null }

export function UnsentQuestion({ signingOut: { unsentCount, isLeaving, leaveUnsent, stay }, finalFocus }: UnsentQuestionProps) {
  // It goes on saying the same on the way out.
  const [count, setCount] = useState(unsentCount)
  if (unsentCount > 0 && unsentCount !== count) setCount(unsentCount)
  const isOne = count === 1
  // It takes the place of the button that asked to leave.
  const settled = useSettled(String(unsentCount > 0))

  return (
    <AlertDialog open={unsentCount > 0} onOpenChange={(open) => (open || isLeaving ? undefined : stay())}>
      <AlertDialogContent finalFocus={() => finalFocus() ?? true}>
        <AlertDialogHeader>
          <AlertDialogTitle>{isOne ? "Sair com 1 lance sem enviar?" : `Sair com ${String(count)} lances sem enviar?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {isOne
              ? "Ele fica guardado neste aparelho e só sobe quando você entrar de novo com esta conta."
              : "Eles ficam guardados neste aparelho e só sobem quando você entrar de novo com esta conta."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isLeaving}>Cancelar</AlertDialogCancel>
          <SaveButton isSaving={isLeaving} onClick={settled(leaveUnsent)}>
            Sair
          </SaveButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
