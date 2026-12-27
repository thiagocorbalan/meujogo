import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { ReactNode } from "react"
import { DetailHeader, RootHeader } from "@meujogo/ui/components/mj/header"
import { ScreenFocus } from "./screen-focus"

const route = vi.hoisted(() => ({ pathname: "" }))

vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }))

beforeEach(() => {
  route.pathname = "/g/racha"
})

afterEach(cleanup)

const app = (content: ReactNode) => (
  <>
    {content}
    <ScreenFocus />
  </>
)

const list = (
  <div key="list">
    <RootHeader title="Grupo" group="Racha" avatar={null} />
    <button type="button">Jogadores</button>
  </div>
)

test("leaves the focus alone on the first screen", () => {
  render(app(list))

  expect(document.activeElement).toBe(document.body)
})

test("takes the focus that went away with the previous screen to the title of the new one, and back", () => {
  const { rerender } = render(app(list))
  screen.getByRole("button", { name: "Jogadores" }).focus()

  route.pathname = "/g/racha/manage/players"
  rerender(app(<DetailHeader key="detail" title="Jogadores" />))
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Jogadores" }))

  route.pathname = "/g/racha"
  rerender(app(list))
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Grupo" }))
})

test("keeps the focus that is still on the screen, like the link of a tab", () => {
  const { rerender } = render(app(list))
  const link = screen.getByRole("button", { name: "Jogadores" })
  link.focus()

  route.pathname = "/g/racha/ranking"
  rerender(app(list))

  expect(document.activeElement).toBe(link)
})

test("keeps the focus of a field that takes it by itself", () => {
  const { rerender } = render(app(list))

  route.pathname = "/g/racha/new"
  rerender(
    app(
      <div key="new">
        <DetailHeader title="Novo" />
        <input aria-label="Nome" autoFocus />
      </div>
    )
  )

  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Nome" }))
})

test("moves the focus only once for each screen", () => {
  const { rerender } = render(app(list))
  route.pathname = "/g/racha/manage/players"
  rerender(app(<DetailHeader key="detail" title="Jogadores" />))
  ;(document.activeElement as HTMLElement).blur()

  rerender(app(<DetailHeader key="detail" title="Jogadores" subtitle="19 ativos" />))

  expect(document.activeElement).toBe(document.body)
})
