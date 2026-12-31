import { readFileSync } from "node:fs"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@meujogo/ui/components/ui/select"
import { Providers } from "./providers"

afterEach(cleanup)

const scrollbarStyles = () => [...document.querySelectorAll("style")].filter((style) => style.textContent.includes("scrollbar-width"))

const openSelect = (
  <Select open>
    <SelectTrigger>
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value="1">Primeiro</SelectItem>
    </SelectContent>
  </Select>
)

it("Base UI adds no `<style>`, because the same rules are in the CSS of the app", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }))
  const { unmount } = render(<Providers>{openSelect}</Providers>)
  await screen.findByRole("option", { name: "Primeiro" })
  expect(scrollbarStyles()).toEqual([])
  unmount()

  render(openSelect)
  await screen.findByRole("option", { name: "Primeiro" })
  const withoutSpaces = (css: string) => css.replace(/[\s;]/g, "")
  expect(scrollbarStyles()).toHaveLength(1)
  expect(withoutSpaces(readFileSync("app/globals.css", "utf8"))).toContain(withoutSpaces(scrollbarStyles()[0].textContent))
  vi.unstubAllGlobals()
})
