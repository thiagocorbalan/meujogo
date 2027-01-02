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

  it("has the logo, outside the switcher, and the crest and the name of the group inside it", () => {
    render(<RootHeader group="Racha do Bolinha" crest={<i data-testid="crest" />} avatar="RF" />)

    const switcher = screen.getByRole("button", { name: "Trocar de grupo, Racha do Bolinha" })
    const logo = screen.getByRole("img", { name: "Meu Jogo" })
    expect(logo.closest("button")).toBeNull()
    expect(switcher.contains(screen.getByTestId("crest"))).toBe(true)
    expect(switcher.textContent).toBe("Racha do Bolinha")
  })

  it("shows the initials of a group without a crest", () => {
    render(<RootHeader group="Racha do Bolinha" avatar="RF" />)

    const switcher = screen.getByRole("button", { name: "Trocar de grupo, Racha do Bolinha" })
    expect(switcher.querySelector('[data-slot="group-crest"]')?.textContent).toBe("RB")
  })

  it("cuts a long name with an ellipsis, never the logo", () => {
    const longName = "Osamigosdofutebolderuadavilamadalena2026"
    render(<RootHeader group={longName} avatar="RF" />)

    expect(screen.getByText(longName).classList.contains("truncate")).toBe(true)
    const logo = screen.getByRole("img", { name: "Meu Jogo" }).closest('[data-slot="brand-mark"]')
    expect(logo?.classList.contains("shrink-0")).toBe(true)
  })

  it("keeps the logo and the crest at a fixed size, since the bar does not grow with the font of the browser", () => {
    render(<RootHeader group="Racha do Bolinha" avatar="RF" />)

    const logo = screen.getByRole("img", { name: "Meu Jogo" }).closest('[data-slot="brand-mark"]')
    expect(logo?.classList.contains("h-[48px]")).toBe(true)
    expect(document.querySelector('[data-slot="group-crest"]')?.classList.contains("size-[24px]")).toBe(true)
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

  it("cuts a long subtitle between the two buttons", () => {
    const subtitle = "10/11 · Centro Esportivo Municipal Professor Antônio Carlos"
    render(<DetailHeader title="Sessão de terça" subtitle={subtitle} />)

    const classes = screen.getByText(subtitle).classList
    expect([classes.contains("truncate"), classes.contains("max-w-full")]).toEqual([true, true])
  })
})
