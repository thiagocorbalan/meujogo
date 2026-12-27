import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { JoinRequestRow } from "./join-request-row.tsx"

afterEach(cleanup)

it("says who asks and as whom, and each button names the person", () => {
  const onApprove = vi.fn()
  const onDecline = vi.fn()
  render(<JoinRequestRow name="Igor Matos" initials="IM" detail="Jogador: Igão" onApprove={onApprove} onDecline={onDecline} />)

  expect(screen.getByRole("listitem").textContent).toContain("Igor MatosJogador: Igão")
  fireEvent.click(screen.getByRole("button", { name: "Aprovar Igor Matos" }))
  expect(onApprove).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole("button", { name: "Recusar Igor Matos" }))
  expect(onDecline).toHaveBeenCalledTimes(1)
})

it("locks both buttons while one of them is on its way, without losing the focus", () => {
  const onDecline = vi.fn()
  const row = (answering?: "approve") => (
    <JoinRequestRow name="Igor" initials="I" detail="Sou novo" onApprove={() => {}} onDecline={onDecline} answering={answering} disabled={Boolean(answering)} />
  )
  const { rerender } = render(row())
  const approve = screen.getByRole("button", { name: "Aprovar Igor" })
  approve.focus()

  rerender(row("approve"))
  fireEvent.click(screen.getByRole("button", { name: "Recusar Igor" }))

  expect(approve.getAttribute("aria-busy")).toBe("true")
  expect(document.activeElement).toBe(approve)
  expect(onDecline).not.toHaveBeenCalled()
})
