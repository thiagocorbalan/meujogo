import type { ComponentProps } from "react"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { BottomNav, NAV_ITEMS } from "./bottom-nav.tsx"

afterEach(cleanup)

const items = NAV_ITEMS.map((item) => ({ ...item, href: `/g/racha/${item.id}` }))

function RouterLink(props: ComponentProps<"a">) {
  return <a data-router-link {...props} />
}

describe("BottomNav", () => {
  it("announces only the current tab", () => {
    render(<BottomNav active="group" items={items} />)

    const current = screen.getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page")
    expect(current.map((link) => link.textContent)).toEqual(["Grupo"])
  })

  it("renders every tab with the given link component", () => {
    render(<BottomNav active="home" items={items} linkComponent={RouterLink} />)

    const links = screen.getAllByRole("link")
    expect(links.map((link) => link.textContent)).toEqual(["Início", "Jogo", "Ranking", "Grupo", "Perfil"])
    expect(links.every((link) => link.hasAttribute("data-router-link"))).toBe(true)
    expect(links[2].getAttribute("href")).toBe("/g/racha/ranking")
  })

  it("lets the keyboard reach every tab, with a visible focus", () => {
    render(<BottomNav active="home" items={items} />)

    for (const link of screen.getAllByRole("link")) {
      link.focus()
      expect(document.activeElement).toBe(link)
      expect(link.className).toContain("focus-visible:ring-3")
    }
  })
})
