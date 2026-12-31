import { cleanup, render } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, test, vi } from "vitest"
import GlobalError from "./global-error"

vi.mock("./fonts", () => ({ lexend: { variable: "lexend" }, manrope: { variable: "manrope" }, rajdhani: { variable: "rajdhani" } }))

const html = renderToStaticMarkup(<GlobalError />)
const page = new DOMParser().parseFromString(html, "text/html")

test("says it was not the person's fault, under the logo, in Portuguese and with the fonts of the app", () => {
  expect(page.querySelector("h1")?.textContent).toBe("Algo deu errado do nosso lado.")
  expect(page.body.textContent).toContain("Tente de novo em instantes.")
  expect(page.querySelector('[data-slot="brand-mark"]')).not.toBeNull()
  expect([page.documentElement.lang, page.documentElement.className]).toEqual(["pt-BR", "lexend manrope rajdhani"])
})

test("tries again with a link to the same address, which works without scripts", () => {
  const link = page.querySelector("a")

  expect([link?.textContent, link?.getAttribute("href")]).toEqual(["Tentar de novo", ""])
  expect(page.querySelector("form, script")).toBeNull()
})

test("has no inline style, which the Content Security Policy refuses", () => {
  expect(page.querySelector("style, [style]")).toBeNull()
})

describe("the theme", () => {
  afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function isDark({ isDeviceDark }: { isDeviceDark: boolean }) {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: isDeviceDark && query === "(prefers-color-scheme: dark)" }))
    render(<GlobalError />, { container: document as unknown as HTMLElement, baseElement: document.documentElement })
    expect(document.querySelector("h1")?.textContent).toBe("Algo deu errado do nosso lado.")
    return document.documentElement.classList.contains("dark")
  }

  test.each([
    ["dark", false, true],
    ["light", true, false],
    ["system", true, true],
    ["system", false, false],
    [null, true, true],
  ])("saved as %s, on a device whose dark mode is %s", (saved, isDeviceDark, expected) => {
    if (saved) localStorage.setItem("theme", saved)

    expect(isDark({ isDeviceDark })).toBe(expected)
  })

  test("follows the device when the browser refuses the storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("refused", "SecurityError")
    })

    expect(isDark({ isDeviceDark: true })).toBe(true)
  })
})
