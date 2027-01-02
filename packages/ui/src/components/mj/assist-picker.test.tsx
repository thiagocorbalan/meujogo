import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { AssistPicker } from "./assist-picker.tsx"

afterEach(cleanup)

const TEAM = {
  title: "Time Vermelho",
  vestHex: "#D93636",
  players: [
    { id: "g", name: "Guga", initials: "GU" },
    { id: "t", name: "Teteu", initials: "TE" },
  ],
}

it("asks who gave the assist among the teammates, or that there was none", () => {
  const onChoose = vi.fn()
  const onSkip = vi.fn()
  render(<AssistPicker team={TEAM} onChoose={onChoose} onSkip={onSkip} durationMs={5000} />)
  const mates = within(screen.getByRole("group", { name: "Assistência de?" }))
  expect(mates.getAllByRole("button")).toHaveLength(2)

  fireEvent.click(mates.getByRole("button", { name: /Teteu/ }))
  fireEvent.click(screen.getByRole("button", { name: "Sem assistência" }))
  expect(onChoose).toHaveBeenCalledExactlyOnceWith("t")
  expect(onSkip).toHaveBeenCalledOnce()
})

it("empties the rail in the time of the question, and hides it from who asked for less motion", () => {
  const { container } = render(<AssistPicker team={TEAM} onChoose={vi.fn()} onSkip={vi.fn()} durationMs={5000} />)

  const rail = container.querySelector<HTMLElement>(".mj-drain")
  expect(rail?.style.animationDuration).toBe("5000ms")
  expect(rail?.closest(".motion-reduce\\:hidden")).not.toBeNull()
})

it("without a team, asks only whether there was an assist, and does not say that nobody is there", () => {
  render(<AssistPicker onChoose={vi.fn()} onSkip={vi.fn()} />)

  expect(screen.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["Sem assistência"])
  expect(screen.queryByText("Não tem ninguém em campo.")).toBeNull()
})

it("without a time nor a way to skip, shows only the teammates", () => {
  const { container } = render(<AssistPicker team={TEAM} onChoose={vi.fn()} />)

  expect(container.querySelector(".mj-drain")).toBeNull()
  expect(screen.queryByRole("button", { name: "Sem assistência" })).toBeNull()
})
