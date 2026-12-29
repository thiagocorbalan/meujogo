import { fireEvent, screen, waitFor } from "@testing-library/react"
import { expect } from "vitest"

/** Whether the browser would ask before the tab closes. */
export function closeTab(): boolean {
  const event = new Event("beforeunload", { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

export const isAskingToLeave = () => screen.queryByRole("alertdialog", { name: "Sair sem salvar?" }) !== null

export async function answerLeaving(answer: "Continuar editando" | "Sair"): Promise<void> {
  await waitFor(() => expect(isAskingToLeave()).toBe(true))
  fireEvent.click(screen.getByRole("button", { name: answer }))
  await waitFor(() => expect(isAskingToLeave()).toBe(false))
}
