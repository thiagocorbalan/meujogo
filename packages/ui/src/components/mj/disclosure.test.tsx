import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { Disclosure } from "./disclosure.tsx"

afterEach(cleanup)

it("starts closed, and its title opens and closes it", () => {
  render(<Disclosure title="Configuração do jogo">12 min</Disclosure>)
  const title = screen.getByText("Configuração do jogo")
  const { open } = screen.getByRole<HTMLDetailsElement>("group")
  fireEvent.click(title)
  const { open: isOpenAfterTap } = screen.getByRole<HTMLDetailsElement>("group")
  fireEvent.click(title)

  expect([open, isOpenAfterTap, screen.getByRole<HTMLDetailsElement>("group").open]).toEqual([false, true, false])
})
