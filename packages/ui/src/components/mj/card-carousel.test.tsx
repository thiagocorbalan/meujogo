import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { CardCarousel } from "./card-carousel.tsx"

afterEach(cleanup)

it("is a list that the keyboard can reach and scroll", () => {
  render(
    <CardCarousel aria-label="Destaques da noite">
      <p key="a">Ana</p>
      <p key="b">Bia</p>
    </CardCarousel>
  )

  const carousel = screen.getByRole("region", { name: "Destaques da noite" })
  expect(carousel.tabIndex).toBe(0)
  expect(within(carousel).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Ana", "Bia"])
})
