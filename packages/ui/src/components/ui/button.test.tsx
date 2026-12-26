import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { Button, buttonVariants } from "./button.tsx"

describe("Button", () => {
  it("renders an accessible button with its label", () => {
    render(<Button>Confirmar presença</Button>)

    expect(
      screen.getByRole("button", { name: "Confirmar presença" })
    ).toBeInstanceOf(HTMLButtonElement)
  })

  it.each([
    { variant: "default", size: "default" },
    { variant: "outline", size: "default" },
    { variant: "destructive", size: "sm" },
  ] as const)("gives a link the same classes as the button, for %o", (look) => {
    render(<Button {...look}>{look.variant}</Button>)

    expect(buttonVariants(look)).toBe(screen.getByRole("button", { name: look.variant }).className)
  })

  it("leaves a single text size to a link", () => {
    expect(buttonVariants().match(/(?<!\S)text-(xs|sm|base)(?!\S)/g)).toEqual(["text-base"])
  })
})
