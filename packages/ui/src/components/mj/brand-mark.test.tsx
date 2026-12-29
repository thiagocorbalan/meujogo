import { cleanup, render, screen } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { afterEach, describe, expect, it } from "vitest"
import { BrandMark } from "./brand-mark.tsx"

afterEach(cleanup)

const image = () => document.querySelector('[data-slot="brand-mark"] img')

describe("BrandMark", () => {
  it("is announced as Meu Jogo", () => {
    render(<BrandMark />)

    expect(screen.getAllByRole("img")).toHaveLength(1)
    expect(screen.getByRole("img", { name: "Meu Jogo" })).toBeDefined()
  })

  it("is decorative with an empty label", () => {
    render(<BrandMark label="" />)

    expect(image()).not.toBeNull()
    expect(screen.queryByRole("img")).toBeNull()
  })

  it.each([
    ["primary", [160, 320, 480]],
    ["symbol", [80, 160, 240]],
  ] as const)("%s has one file for each screen density", (variant, heights) => {
    render(<BrandMark variant={variant} />)

    const files = image()?.getAttribute("srcset")?.split(", ") ?? []
    expect(files).toHaveLength(3)
    heights.forEach((height, index) => {
      expect(files[index]).toMatch(new RegExp(`meujogo-escudo-${height}\\.webp.* ${index + 1}x$`))
    })
    expect(image()?.getAttribute("src")).toContain(`meujogo-escudo-${heights[0]}.webp`)
  })

  it.each(["primary", "symbol"] as const)("%s reserves the width of the shield before it loads", (variant) => {
    render(<BrandMark variant={variant} />)

    const ratio = Number(image()?.getAttribute("width")) / Number(image()?.getAttribute("height"))
    expect(ratio).toBeCloseTo(0.88, 2)
  })

  it.each(["primary", "symbol"] as const)("%s does not wait for the scroll to load", (variant) => {
    render(<BrandMark variant={variant} />)

    expect(image()?.getAttribute("loading")).not.toBe("lazy")
  })

  it.each([
    ["primary", true],
    ["symbol", false],
  ] as const)("%s asks for its file ahead in the HTML of the server: %s", (variant, expected) => {
    expect(renderToString(<BrandMark variant={variant} />).includes('rel="preload"')).toBe(expected)
  })

  it("takes the class and the props of the span", () => {
    render(<BrandMark className="h-12" id="mark" />)

    expect(document.getElementById("mark")?.classList.contains("h-12")).toBe(true)
  })
})
