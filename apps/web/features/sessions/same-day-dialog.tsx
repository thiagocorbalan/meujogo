import type { CreateSessionRequest } from "@meujogo/shared"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { atHour, fromHour } from "./game-clock"

export type SameDayQuestion = {
  /** When the first game of the day starts. */
  existingStart: string
  request: CreateSessionRequest
}

type SameDayDialogProps = {
  question: SameDayQuestion
  open: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function SameDayDialog({ question, open, onCancel, onConfirm }: SameDayDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(isOpen) => (isOpen ? undefined : onCancel())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Já existe o jogo {fromHour(question.existingStart)}.</AlertDialogTitle>
          <AlertDialogDescription>Criar outro {atHour(question.request.startsAt)}?</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Criar outro</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
