import { cleanup, render } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { iconPath } from "@meujogo/ui/icons"
import { PlayerAvatar } from "./player-avatar.tsx"

afterEach(cleanup)

const drawnIcon = () => document.querySelector("svg path")?.getAttribute("d")

it("shows the initials, without an icon", () => {
  render(<PlayerAvatar initials="RF" />)

  expect(document.body.textContent).toBe("RF")
  expect(drawnIcon()).toBeUndefined()
})

it.each([32, 40, 56] as const)("shows a person when the name gives no initials, at %d px", (size) => {
  render(<PlayerAvatar initials="" size={size} />)

  expect(drawnIcon()).toBe(iconPath("account"))
})

it("shows the icon of what it stands for when it is not a person", () => {
  render(<PlayerAvatar initials="" icon={iconPath("group")} />)

  expect(drawnIcon()).toBe(iconPath("group"))
})
