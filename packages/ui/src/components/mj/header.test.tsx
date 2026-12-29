import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { DetailHeader, ProfileButton, RootHeader } from "./header.tsx"

afterEach(cleanup)

describe("RootHeader", () => {
  it("has no bell while no notification is wired", () => {
    render(<RootHeader group="Racha do Bolinha" avatar="RF" />)

    expect(screen.queryByRole("button", { name: /Notificações/ })).toBeNull()
  })

  it("shows the bell with the count once notifications are wired", () => {
    const onNotifications = vi.fn()
    render(<RootHeader group="Racha do Bolinha" avatar="RF" notifications={3} onNotifications={onNotifications} />)

    fireEvent.click(screen.getByRole("button", { name: "Notificações, 3 novas" }))
    expect(onNotifications).toHaveBeenCalledTimes(1)
  })

  it("announces the group switcher as a dialog and the avatar as the account", () => {
    const onSwitchGroup = vi.fn()
    const onProfile = vi.fn()
    render(<RootHeader group="Racha do Bolinha" avatar="RF" onSwitchGroup={onSwitchGroup} onProfile={onProfile} />)

    const switcher = screen.getByRole("button", { name: "Trocar de grupo, Racha do Bolinha" })
    expect(switcher.getAttribute("aria-haspopup")).toBe("dialog")
    fireEvent.click(switcher)
    fireEvent.click(screen.getByRole("button", { name: "Minha conta" }))

    expect(onSwitchGroup).toHaveBeenCalledTimes(1)
    expect(onProfile).toHaveBeenCalledTimes(1)
  })

  it("drops the large title when collapsed", () => {
    render(<RootHeader group="Racha do Bolinha" avatar="RF" title="Grupo" collapsed />)

    expect(screen.queryByRole("heading", { name: "Grupo" })).toBeNull()
  })

  it("keeps the title in the page when sticky, where it scrolls away on its own", () => {
    render(<RootHeader group="Racha do Bolinha" avatar="RF" title="Grupo" sticky collapsed />)

    expect(screen.getByRole("heading", { level: 1, name: "Grupo" })).toBeDefined()
  })

  it.each(["primary", "symbol"] as const)("shows the crest of the group with the brand %s", (brand) => {
    render(<RootHeader brand={brand} group="Racha do Bolinha" crest={<i data-testid="crest" />} avatar="RF" />)

    const switcher = screen.getByRole("button", { name: "Trocar de grupo, Racha do Bolinha" })
    expect(switcher.contains(screen.getByTestId("crest"))).toBe(true)
    // Only on the home tab: elsewhere the crest takes the place of the logo.
    expect(screen.queryAllByRole("img", { name: "Meu Jogo" })).toHaveLength(brand === "primary" ? 1 : 0)
    expect(document.querySelectorAll('[data-slot="brand-mark"]')).toHaveLength(brand === "primary" ? 1 : 0)
  })

  it("shows the logo in the switcher of a group without a crest", () => {
    render(<RootHeader group="Racha do Bolinha" avatar="RF" />)

    const switcher = screen.getByRole("button", { name: "Trocar de grupo, Racha do Bolinha" })
    expect(switcher.querySelector('[data-slot="brand-mark"] img')).not.toBeNull()
  })
})

describe("ProfileButton", () => {
  it("opens the account outside the root header too", () => {
    const onClick = vi.fn()
    render(<ProfileButton avatar="RF" onClick={onClick} />)

    fireEvent.click(screen.getByRole("button", { name: "Minha conta" }))

    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

describe("DetailHeader", () => {
  it("has a back button only when there is somewhere to go back to", () => {
    const { rerender } = render(<DetailHeader title="Convite" />)
    expect(screen.queryByRole("button")).toBeNull()

    rerender(<DetailHeader title="Convite" onBack={() => {}} />)
    expect(screen.getByRole("button", { name: "Voltar" })).toBeDefined()
  })
})
