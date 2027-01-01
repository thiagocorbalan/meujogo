import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, test } from "vitest"
import { BlockedReason } from "./blocked-reason"
import { SaveButton } from "./save-button"

afterEach(cleanup)

const REASON = "Precisa de internet para encerrar."
const dialogWith = (reason: string | undefined) => (
  <BlockedReason reason={reason} isInDialog>
    {(blockedById) => (
      <SaveButton isSaving={false} blockedById={blockedById}>
        Encerrar
      </SaveButton>
    )}
  </BlockedReason>
)
const encerrar = () => screen.getByRole("button", { name: "Encerrar" })

test("a reason that comes with the dialog open is read out, and describes the button that it turns off", () => {
  const { rerender } = render(dialogWith(undefined))
  const region = screen.getByRole("status")
  expect(region.textContent).toBe("")
  expect(encerrar().getAttribute("aria-describedby")).toBeNull()
  rerender(dialogWith(REASON))

  expect(screen.getByRole("status")).toBe(region)
  expect(document.getElementById(encerrar().getAttribute("aria-describedby") ?? "")).toBe(region)
  expect(region.textContent).toBe(REASON)
  expect(encerrar().getAttribute("aria-disabled")).toBe("true")
})
