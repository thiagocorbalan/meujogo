import Link from "next/link"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { toast, Toaster } from "@meujogo/ui/components/ui/sonner"
import { NavigationContext, useNavigation } from "../navigation/navigation"
import { useHeldNavigation } from "./use-held-navigation"

vi.mock("next/navigation", () => ({ useRouter: () => null }))

const open = { push: vi.fn(), replace: vi.fn(), back: vi.fn() }
const answer = vi.fn<typeof fetch>()

beforeEach(() => {
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  vi.stubGlobal("fetch", answer)
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

function Back() {
  const navigation = useNavigation()
  return <button onClick={navigation.back}>Voltar</button>
}

function Shell() {
  const { navigation, holdLink } = useHeldNavigation(open)
  return (
    <NavigationContext value={navigation}>
      <div onClickCapture={holdLink}>
        <Back />
        <Link href="/g/racha">Jogo</Link>
        <a href="/sign-in" target="_blank">Entrar</a>
      </div>
      <Toaster />
    </NavigationContext>
  )
}

const offline = () => Promise.reject(new TypeError("Failed to fetch"))

test.each(["Voltar", "Jogo"])("without network, %s stays where it is and says why, once", async (name) => {
  answer.mockImplementation(offline)
  render(<Shell />)
  fireEvent.click(screen.getByText(name))
  await screen.findByText("Sem conexão. Tenta de novo em instantes.")
  fireEvent.click(screen.getByText(name))
  await waitFor(() => expect(answer).toHaveBeenCalledTimes(2))

  expect(screen.getAllByText("Sem conexão. Tenta de novo em instantes.")).toHaveLength(1)
  expect(open.back).not.toHaveBeenCalled()
  expect(open.push).not.toHaveBeenCalled()
})

test("a link does not leave by itself, even with network", () => {
  answer.mockResolvedValue(new Response())
  render(<Shell />)

  expect(fireEvent.click(screen.getByText("Jogo"))).toBe(false)
})

test("goes on once anything answers, only once for two taps", async () => {
  answer.mockResolvedValue(new Response("", { status: 503 }))
  render(<Shell />)
  fireEvent.click(screen.getByText("Jogo"))
  fireEvent.click(screen.getByText("Jogo"))

  await waitFor(() => expect(open.push).toHaveBeenCalledWith(`${window.location.origin}/g/racha`))
  expect(open.push).toHaveBeenCalledOnce()
})

test("a link to another tab takes nobody out of the match", () => {
  render(<Shell />)

  expect(fireEvent.click(screen.getByText("Entrar"))).toBe(true)
  expect(answer).not.toHaveBeenCalled()
})
