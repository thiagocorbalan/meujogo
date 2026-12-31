import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { createPortal } from "react-dom"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { AlertDialog, AlertDialogContent } from "./alert-dialog.tsx"
import { Dialog, DialogContent } from "./dialog.tsx"
import { Sheet, SheetContent } from "./sheet.tsx"

/** What closes never gets out of the screen. */
beforeEach(() => {
  Element.prototype.getAnimations = () => [{ finished: new Promise(() => {}) } as unknown as Animation]
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(Element.prototype, "getAnimations")
})

type ModalProps = { open: boolean; children: ReactNode }

const MODALS = {
  sheet: ({ open, children }: ModalProps) => (
    <Sheet open={open}>
      <SheetContent>{children}</SheetContent>
    </Sheet>
  ),
  dialog: ({ open, children }: ModalProps) => (
    <Dialog open={open}>
      <DialogContent>{children}</DialogContent>
    </Dialog>
  ),
  "alert dialog": ({ open, children }: ModalProps) => (
    <AlertDialog open={open}>
      <AlertDialogContent>{children}</AlertDialogContent>
    </AlertDialog>
  ),
}

it.each(["sheet", "dialog", "alert dialog"] as const)("a %s takes no answer on its way out, by touch or keyboard, until it opens again", (name) => {
  const Modal = MODALS[name]
  const onSave = vi.fn()
  const modal = (open: boolean) => (
    <Modal open={open}>
      <button onClick={onSave}>Salvar</button>
      {createPortal(<button onClick={onSave}>Excluir</button>, document.body)}
    </Modal>
  )
  const answerAll = () => {
    for (const answer of ["Salvar", "Excluir"]) {
      for (const detail of [1, 0]) fireEvent.click(screen.getByText(answer), { detail })
    }
  }
  const { rerender } = render(modal(true))
  answerAll()
  expect(onSave).toHaveBeenCalledTimes(4)

  rerender(modal(false))
  answerAll()
  expect(onSave).toHaveBeenCalledTimes(4)

  rerender(modal(true))
  answerAll()
  expect(onSave).toHaveBeenCalledTimes(8)
})
