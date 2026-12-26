import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { iconPath } from "@meujogo/ui/icons"
import { GroupSwitcher } from "./group-switcher.tsx"

afterEach(cleanup)

const GROUPS = [
  { id: "racha-do-bolinha", name: "Racha do Bolinha", role: "Dono" },
  { id: "pelada-de-quinta", name: "Pelada de quinta", role: "Jogador" },
]

describe("GroupSwitcher", () => {
  it("lists each group with the initials and the role of the person", () => {
    render(<GroupSwitcher groups={GROUPS} onSelect={() => {}} />)

    expect(screen.getAllByRole("button").map((row) => row.textContent)).toEqual([
      "RBRacha do BolinhaDono",
      "PQPelada de quintaJogador",
    ])
  })

  it("shows the group icon in place of the emblem when the name has no letter or number", () => {
    render(<GroupSwitcher groups={[{ id: "fogo", name: "🔥", role: "Dono" }]} onSelect={() => {}} />)

    expect(screen.getByRole("button").querySelector("svg path")?.getAttribute("d")).toBe(iconPath("group"))
  })

  it("marks the current group in words, not only by color", () => {
    render(<GroupSwitcher groups={GROUPS} current="pelada-de-quinta" onSelect={() => {}} />)

    expect(screen.getAllByRole("img", { name: "Grupo atual" })).toHaveLength(1)
    expect(screen.getByRole("button", { name: /Pelada de quinta.*Jogador.*Grupo atual/ })).toBeDefined()
  })

  it("tells which group was chosen", () => {
    const onSelect = vi.fn()
    render(<GroupSwitcher groups={GROUPS} current="racha-do-bolinha" onSelect={onSelect} />)

    fireEvent.click(screen.getByRole("button", { name: /Pelada de quinta/ }))

    expect(onSelect).toHaveBeenCalledWith("pelada-de-quinta")
  })

  it("lets the keyboard reach every group, with a visible focus", () => {
    render(<GroupSwitcher groups={GROUPS} onSelect={() => {}} />)

    for (const row of screen.getAllByRole("button")) {
      row.focus()
      expect(document.activeElement).toBe(row)
      expect(row.className).toContain("focus-visible:ring-3")
    }
  })

  it("shows the only group of a person with one", () => {
    render(<GroupSwitcher groups={GROUPS.slice(0, 1)} current="racha-do-bolinha" onSelect={() => {}} />)

    expect(screen.getAllByRole("listitem")).toHaveLength(1)
  })
})
