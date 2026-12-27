import { cleanup, fireEvent, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { renderSignedIn } from "../../../features/group-shell/testing"
import Page from "./page"

const router = vi.hoisted(() => ({ replace: vi.fn(), back: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => router }))

afterEach(cleanup)

test("has the way out of the app and the way back to the group", () => {
  renderSignedIn(<Page />)

  expect(screen.getByRole("heading", { level: 1, name: "Minha conta" })).toBeDefined()
  expect(screen.getByRole("button", { name: "Sair" })).toBeDefined()
  fireEvent.click(screen.getByRole("button", { name: "Voltar" }))

  expect(router.replace).toHaveBeenCalledWith("/")
})
