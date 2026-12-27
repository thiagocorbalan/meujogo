import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { iconPath } from "@meujogo/ui/icons"
import { stubImages } from "@meujogo/ui/lib/testing"
import { GroupCrest } from "./group-crest.tsx"

afterEach(cleanup)

const crest = () => document.querySelector<HTMLElement>('[data-slot="group-crest"]')!
const image = () => document.querySelector("img")

it("shows the initials over the color of the group, in the color it is given", () => {
  render(<GroupCrest name="Racha do Bolinha" color="#F2C200" initialsColor="#1C1426" />)

  expect(crest().textContent).toBe("RB")
  expect(crest().style.backgroundColor).toBe("rgb(242, 194, 0)")
  expect(crest().style.color).toBe("rgb(28, 20, 38)")
})

it("is the purple of the app without a color", () => {
  render(<GroupCrest name="Racha do Bolinha" color={null} />)

  expect(crest().getAttribute("style")).toBeNull()
  expect(crest().className).toContain("bg-purple")
})

it("shows the icon of a group when the name has no letter or number", () => {
  render(<GroupCrest name="🔥" />)

  expect(crest().querySelector("path")?.getAttribute("d")).toBe(iconPath("group"))
})

it("trades the initials and the color for white once the emblem opens, so that a transparent one shows neither", () => {
  render(<GroupCrest name="Racha" color="#F2C200" emblem="https://api.test/uploads/a.webp" />)
  expect(image()?.className).toContain("invisible")
  expect(crest().textContent).toBe("R")

  fireEvent.load(image()!)

  expect(image()?.className).not.toContain("invisible")
  expect(crest().textContent).toBe("")
  expect(crest().style.backgroundColor).toBe("")
  expect(crest().className).toContain("bg-white")
})

it("keeps the initials when the emblem does not open, and tries the next one", () => {
  const { rerender } = render(<GroupCrest name="Racha" emblem="https://api.test/uploads/gone.webp" />)
  fireEvent.error(image()!)
  expect(image()?.className).toContain("invisible")
  expect(screen.getByText("R")).toBeDefined()

  rerender(<GroupCrest name="Racha" emblem="https://api.test/uploads/b.webp" />)
  fireEvent.load(image()!)
  expect(image()?.src).toBe("https://api.test/uploads/b.webp")
  expect(image()?.className).not.toContain("invisible")
})

it("shows a file that was not sent yet and frees it afterwards", () => {
  const stub = stubImages({ width: 10, height: 10 })
  const { unmount } = render(<GroupCrest name="Racha" emblem={new File(["x"], "a.png")} />)
  expect(image()?.src).toBe("blob:1")

  unmount()

  expect(stub.heldUrls.size).toBe(0)
  stub.restore()
})
