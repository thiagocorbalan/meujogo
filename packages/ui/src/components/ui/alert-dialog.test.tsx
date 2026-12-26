import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./alert-dialog.tsx"

afterEach(cleanup)

it("fits the screen by scrolling the text, never the actions", () => {
  render(
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogHeader data-testid="text">
          <AlertDialogTitle>{"a".repeat(300)}</AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter data-testid="actions">
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  expect(screen.getByRole("alertdialog").className).toContain("max-h-[calc(100dvh-2rem)]")
  expect(screen.getByTestId("text").classList.contains("overflow-y-auto")).toBe(true)
  expect(screen.getByTestId("actions").classList.contains("shrink-0")).toBe(true)
})
