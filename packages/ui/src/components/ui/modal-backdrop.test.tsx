import { cleanup, render } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it } from "vitest"
import { AlertDialog, AlertDialogContent, AlertDialogTitle } from "./alert-dialog.tsx"
import { Dialog, DialogContent, DialogTitle } from "./dialog.tsx"
import { Sheet, SheetContent, SheetTitle } from "./sheet.tsx"

afterEach(cleanup)

const backdrops = () => [...document.querySelectorAll(".modal-backdrop")]

const MODALS = {
  sheet: (children?: ReactNode) => (
    <Sheet open>
      <SheetContent side="bottom">
        <SheetTitle>Folha</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  ),
  dialog: (children?: ReactNode) => (
    <Dialog open>
      <DialogContent>
        <DialogTitle>Diálogo</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  ),
  "alert-dialog": (children?: ReactNode) => (
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogTitle>Confirmação</AlertDialogTitle>
        {children}
      </AlertDialogContent>
    </AlertDialog>
  ),
}

describe("the backdrop of a modal", () => {
  it.each(["sheet", "dialog", "alert-dialog"] as const)("has the shared style behind a %s", (name) => {
    render(MODALS[name]())

    expect(backdrops().map((backdrop) => backdrop.getAttribute("data-slot"))).toEqual([`${name}-overlay`])
  })

  it.each(["dialog", "alert-dialog"] as const)("also covers the sheet that is under a %s", (name) => {
    render(MODALS.sheet(MODALS[name]()))

    const [below, above] = backdrops()
    const sheet = document.querySelector('[data-slot="sheet-content"]')!
    expect(above?.getAttribute("data-slot")).toBe(`${name}-overlay`)
    expect(sheet.compareDocumentPosition(above!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Inside the sheet, the backdrop would blur nothing but the sheet itself.
    expect(sheet.contains(above!)).toBe(false)
    // The lighter second veil depends on this relation.
    expect(above?.matches(".modal-backdrop ~ * .modal-backdrop")).toBe(true)
    expect(below?.matches(".modal-backdrop ~ * .modal-backdrop")).toBe(false)
  })
})
