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
    ["primary", "meujogo-escudo.svg"],
    ["symbol", "meujogo-escudo-pequeno.svg"],
  ] as const)("%s shows %s", (variant, file) => {
    render(<BrandMark variant={variant} />)

    expect(image()?.getAttribute("src")).toContain(file)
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

  it("does not ask for the full shield ahead with a low priority", () => {
    expect(renderToString(<BrandMark fetchPriority="low" />)).not.toContain('rel="preload"')
  })

  it("takes the class and the props of the span", () => {
    render(<BrandMark className="h-12" id="mark" />)

    expect(document.getElementById("mark")?.classList.contains("h-12")).toBe(true)
  })
})
