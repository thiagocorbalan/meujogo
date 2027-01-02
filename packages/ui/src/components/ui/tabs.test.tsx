import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import path from "node:path"
import { cleanup, render, screen } from "@testing-library/react"
import { compile } from "tailwindcss"
import { afterEach, describe, expect, test } from "vitest"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs"

const STYLES = path.resolve(import.meta.dirname, "../../styles")
const { resolve } = createRequire(import.meta.url)

/** The theme of the app has its own variants, which change the weight of each rule. */
const theme = readFile(path.join(STYLES, "globals.css"), "utf8")

/** jsdom ignores what is inside a layer, so the utilities come without one. */
const PACKAGES: Record<string, string> = { tailwindcss: "@tailwind utilities;", "tw-animate-css": "" }

async function loadStylesheet(id: string, base: string) {
  return { path: id, base, content: PACKAGES[id] ?? (await readFile(resolve(id), "utf8")) }
}

afterEach(() => {
  cleanup()
  document.head.querySelector("style")?.remove()
})

/** jsdom has no pointer, so the rules of `:hover` apply to every tab, with the same weight. */
async function hoverTabs(variant: "default" | "line") {
  render(
    <Tabs defaultValue="on">
      <TabsList variant={variant}>
        <TabsTrigger value="on">Ligada</TabsTrigger>
        <TabsTrigger value="off">Desligada</TabsTrigger>
      </TabsList>
    </Tabs>
  )
  const classes = [...document.querySelectorAll("[class]")].flatMap(({ classList }) => [...classList])
  const css = (await compile(await theme, { base: STYLES, loadStylesheet })).build(classes)
  const style = document.createElement("style")
  style.textContent = css.replaceAll("(hover: hover)", "all").replaceAll(/(?<!\\):hover/g, ":not(.never)")
  document.head.append(style)
}

function colorsOf(name: string) {
  const { backgroundColor, color } = getComputedStyle(screen.getByRole("tab", { name }))
  return { backgroundColor, color }
}

describe("with the mouse over it", () => {
  test("the active pill keeps its colors, and the other one changes", async () => {
    await hoverTabs("default")
    expect(colorsOf("Ligada")).toEqual({
      backgroundColor: "var(--primary)",
      color: "var(--primary-foreground)",
    })
    expect(colorsOf("Desligada")).toEqual({
      backgroundColor: "var(--accent)",
      color: "var(--secondary-foreground)",
    })
  })

  test("in the line, both have the color of the active one", async () => {
    await hoverTabs("line")
    expect(colorsOf("Ligada").color).toBe("var(--mj-ink)")
    expect(colorsOf("Desligada").color).toBe("var(--mj-ink)")
  })
})

test("the panel, which the keyboard reaches, shows the focus ring", () => {
  render(
    <Tabs defaultValue="on">
      <TabsList>
        <TabsTrigger value="on">Ligada</TabsTrigger>
      </TabsList>
      <TabsContent value="on">Texto</TabsContent>
    </Tabs>
  )

  const panel = screen.getByRole("tabpanel")
  expect(panel.tabIndex).toBe(0)
  expect(panel.className).toContain("focus-visible:ring-3")
  expect(panel.className).toContain("focus-visible:ring-ring")
})
